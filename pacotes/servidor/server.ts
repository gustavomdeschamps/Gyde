// Servidor do Gyde: carrega a configuração, abre o banco e monta os módulos (cada um com as próprias rotas).
import express from 'express';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lerEnv } from './ia/chaves.ts';
import path from 'node:path';
import { abrirBanco } from './banco.ts';
import { aplicarRestauracaoPendente } from './copia.ts';
import { setupAuth } from './auth.ts';
import { setupApontar } from './apontar.ts';
import { setupMemoria } from './memoria.ts';
import { setupAgente } from './agente.ts';
import { criarDesempenho } from './ia/desempenho.ts';
import { lerExtras } from './ia/adaptadores.ts';
import { criarCatalogo, lerMedicoes } from './ia/catalogo.ts';
import { PROVEDORES_GRATIS } from './ia/provedores-gratis.ts';
import { criarConexoes, setupConexoes } from './ia/conexoes.ts';
import { criarOrquestrador } from './ia/orquestrador.ts';
import { setupIA } from './ia/rotas.ts';
import { setupCodigoAgente } from './codigo-agente.ts';
import { setupSkills } from './skills-sistema.ts';
import { setupChat } from './chat.ts';
import { criarPesquisa } from './ia/pesquisa.ts';
import { setupVotos } from './votos.ts';
import { setupConfiguracao } from './configuracao.ts';
import { setupPerfil, criarPreferencias } from './perfil.ts';
import { criarImagens } from './imagens.ts';
import { criarBusca } from './busca.ts';
import { agendarCopiaDiaria } from './copia-diaria.ts';
import { setupDiagnostico, registrarErro } from './diagnostico.ts';
import { setupVerificacoes } from './verificacoes.ts';
import { classificar } from './ia/classificar.ts';
import { completar } from './motor.ts';
import { criarProvedores } from './provedores.ts';
import { hostLocal } from './seguranca.ts';
import { criarUso } from './uso.ts';
import type { Request, Response, NextFunction } from 'express';
import type { ErroGyde, AsyncRoute } from './tipos.ts';
import { consulta } from './tipos.ts';
import * as C from '../compartilhado/contratos.ts';
import { responder } from './contratos-servidor.ts';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// O .env do Gyde sempre vence variáveis do Windows com o mesmo nome
// (process.loadEnvFile não sobrescreve as que já existem).
const BASE = path.join(ROOT, '..', '..'); // pasta principal do Gyde (.env, data/, node_modules/)
// no app de desktop o .env fica na pasta de dados do usuário (GYDE_ENV_FILE), não na pasta do programa
const ENV_FILE = process.env.GYDE_ENV_FILE ? path.resolve(process.env.GYDE_ENV_FILE) : path.join(BASE, '.env');
if (existsSync(ENV_FILE)) {
  const doDesktop = process.env.GYDE_DESKTOP === '1' ? { PORT: process.env.PORT, DATA_DIR: process.env.DATA_DIR } : {};
  Object.assign(process.env, lerEnv(readFileSync(ENV_FILE, 'utf8')), doDesktop); // porta e pasta de dados são do app de desktop
}

const PORT = Number(process.env.PORT || 3210);
const ROUTER_URL = (process.env.FREELLMAPI_URL || 'http://127.0.0.1:31415').replace(/\/+$/, '');
// IA offline: Ollama no próprio computador. GYDE_MODO_IA = online | offline | auto (padrão: auto)
const OLLAMA_URL = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const OLLAMA_MODELO = process.env.OLLAMA_MODELO || 'qwen2.5:3b';
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(BASE, 'data');
const IMAGES_DIR = path.join(DATA_DIR, 'images');
const DIST = path.join(ROOT, '..', 'interface', 'dist'); // interface gerada pelo Vite (pacotes/interface)

// ---------- Banco de dados (SQLite embutido no Node) ----------
mkdirSync(IMAGES_DIR, { recursive: true });
// o esquema vem das migrações (migracoes.ts); bancos antigos são atualizados aqui, com cópia antes
const PASTA_COPIAS = path.join(DATA_DIR, 'copias-banco');
aplicarRestauracaoPendente(path.join(DATA_DIR, 'chat.db'), DATA_DIR, PASTA_COPIAS); // cópia restaurada pelas Configurações
const db = abrirBanco(path.join(DATA_DIR, 'chat.db'), { pastaCopias: PASTA_COPIAS });
const preferencias = criarPreferencias(db);

// ---------- Provedor de IA (FreeLLMAPI online ou Ollama offline) ----------
const uso = criarUso(db); // registro de uso do Gyde (uso.ts): um registro por pedido, com o que o provedor informou
const desempenho = criarDesempenho(db); // o que cada modelo tem feito neste computador (sem texto de conversa)
const extras = lerExtras(path.join(DATA_DIR, 'modelos-extras.json')); // provedores adicionais, sem mexer no código
// GYDE_IA_SO=<provedor>[,<provedor>] (ex.: nvidia,groq): usa só esses provedores grátis, direto, com os modelos já medidos
// deles. Serve para medir cada provedor, ou uma combinação, sem o FreeLLMAPI.
const soProvedores = (process.env.GYDE_IA_SO ?? '').split(',').map((id) => PROVEDORES_GRATIS.find((p) => p.id === id.trim())).filter((p) => p !== undefined);
for (const p of soProvedores) {
  const medidos = Object.keys(lerMedicoes().modelos).filter((id) => id.startsWith(`${p.id}:`)).map((id) => ({ id: id.slice(p.id.length + 1) }));
  extras.provedores.push({ id: p.id, url: p.url, chaveEnv: p.chaveEnv, modelos: medidos, ...(p.naoAceita ? { naoAceita: p.naoAceita } : {}) });
}
const provedores = criarProvedores({ routerUrl: ROUTER_URL, routerKey: process.env.FREELLMAPI_KEY || '', ollamaUrl: OLLAMA_URL, ollamaModelo: OLLAMA_MODELO, modo: process.env.GYDE_MODO_IA || 'auto', uso, desempenho, extras: extras.provedores });
const router = provedores.router;
// Conectar IA: chaves coladas na tela, sem o FreeLLMAPI. Sem chave do FreeLLMAPI, a fila é só desses provedores (sem 'auto').
const conexoes = criarConexoes({ medicoes: lerMedicoes() });
const catalogo = criarCatalogo({
  router, desempenho, offline: async () => await provedores.ativo() === 'offline', aoAtualizar: async () => { if (provedores.modo() !== 'offline') await conexoes.atualizar(); }, // "Só offline": nem a lista de modelos é pedida
  extras: () => [...extras.provedores, ...(soProvedores.length ? [] : conexoes.extras())],
  apenas: () => (soProvedores.length ? soProvedores.map((p) => p.id) : process.env.FREELLMAPI_KEY ? null : conexoes.ids()),
});
const orquestrador = criarOrquestrador({ router, provedores, catalogo, desempenho });
const imagens = criarImagens({ pasta: IMAGES_DIR });
const busca = criarBusca(db);

// ---------- API ----------
const app = express();
// Modo pessoal: só atende quem pede por 127.0.0.1 ou localhost. Sem isto, um site aberto no navegador podia apontar o
// próprio domínio para este computador (DNS rebinding) e falar com o Gyde como se fosse a tela dele.
if (process.env.GYDE_MODE !== 'publico') app.use((req, res, next) => (hostLocal(req.headers.host) ? next() : res.status(403).json({ error: 'Abra o Gyde por http://127.0.0.1 neste computador.' })));
app.use(express.json({ limit: '30mb' }));

const asyncRoute: AsyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Cadastro/login (/api/auth/*). Tudo abaixo de /api exige usuário logado, menos o status.
const { requireAuth } = setupAuth(app, db);
const reivindicarOrfas = db.prepare('UPDATE conversations SET user_id = ? WHERE user_id IS NULL');
let orphansClaimed = false;
app.use(['/api', '/images'], (req, res, next) => {
  if (req.baseUrl === '/api' && req.path === '/status') return next();
  requireAuth(req, res, () => {
    // Conversas criadas antes do login existir ficam com a primeira conta confirmada.
    if (!orphansClaimed) {
      const first = consulta<{ id: string }>(db, 'SELECT id FROM users WHERE email_verified = 1 ORDER BY created_at LIMIT 1').get();
      if (first?.id === req.user.id) reivindicarOrfas.run(req.user.id);
      if (first) orphansClaimed = true;
    }
    next();
  });
});

// Versão do código: se os arquivos do Gyde mudarem no disco depois que o servidor iniciou (atualização sem reiniciar
// o servidor), o navegador recebe telas novas de um servidor antigo. O status avisa para a tela pedir o reinício.
const impressaoDoCodigo = () => {
  const pastas = [ROOT, DIST];
  let h = 0;
  for (const dir of pastas) for (const f of existsSync(dir) ? readdirSync(dir).sort() : []) {
    if (!/\.(ts|js|mjs|html|css)$/.test(f)) continue;
    const t = statSync(path.join(dir, f)).mtimeMs;
    for (const c of `${f}:${t}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  }
  return h;
};
const VERSAO_INICIO = impressaoDoCodigo();
let VERSAO_APP = 'desconhecida';
try { VERSAO_APP = (JSON.parse(readFileSync(path.join(BASE, 'package.json'), 'utf8')) as { version?: string }).version ?? VERSAO_APP; } catch { /* sem package.json */ }

app.get('/api/status', asyncRoute(async (_req, res) => {
  const u = await provedores.resumo({ mostrarConta: false });
  let desatualizado = false;
  try { desatualizado = impressaoDoCodigo() !== VERSAO_INICIO; } catch { /* sem como checar */ }
  responder(res, C.Status, { keyConfigured: provedores.temAlgumaChave(), routerOnline: u.online.disponivel, iaAtiva: u.ativo, offlineDisponivel: u.offline.disponivel, imagesEnabled: imagens.ativas(), desatualizado, pessoal: process.env.GYDE_MODE !== 'publico', versao: VERSAO_APP });
}));

// Consumo e limites de IA: só o que o provedor informa (nada inventado).
app.get('/api/uso', asyncRoute(async (req, res) => {
  const pessoal = process.env.GYDE_MODE !== 'publico';
  responder(res, C.Uso, { ...(await provedores.resumo({ mostrarConta: pessoal })), gyde: uso.resumo(req.user.id, { mostrarInternas: pessoal }) });
}));
app.delete('/api/uso', (req, res) => { uso.apagarDe(req.user.id); desempenho.apagarDecisoes(req.user.id); res.json({ ok: true }); });

// ---------- Módulos (cada um registra as próprias rotas) ----------
const skills = setupSkills(app, db, { root: ROOT }); // skills instaláveis (skills-catalogo/*.md + as de cada pessoa)
const memoria = setupMemoria(app, db, { router, ...preferencias }); // memória entre conversas
const { gravarNoEnv } = setupConfiguracao(app, { arquivoEnv: ENV_FILE, routerUrl: ROUTER_URL, provedores, imagens, db, pastaDados: DATA_DIR, asyncRoute }); // chaves e cópia de segurança
setupConexoes(app, { conexoes, gravarNoEnv, asyncRoute, aoMudar: () => provedores.definirChave(process.env.FREELLMAPI_KEY ?? '') }); // Conectar IA
const { preferenciasIA } = setupIA(app, { preferencias, catalogo, desempenho, avisoExtras: extras.erro, asyncRoute }); // modo de resposta e modelos ligados
setupChat(app, db, { router, catalogo, uso, imagens, busca, asyncRoute, preferencias, skills, memoria, orquestrador, preferenciasIA, pesquisa: criarPesquisa({ permitida: () => provedores.modo() !== 'offline' }) }); // conversas e mensagens
setupVotos(app, db, { router, orquestrador, asyncRoute }); // polegar e "Comparar respostas" (só neste computador)
setupApontar(app, { router, catalogo, asyncRoute, uso }); // "Mostrar o erro" num print (modelo com visão)
setupAgente(app, { router, catalogo, asyncRoute }); // agente do navegador da extensão do Chrome
setupCodigoAgente(app, db, { router, asyncRoute, dataDir: DATA_DIR, uso, catalogo, orquestrador, preferenciasIA }); // Forja: trabalha numa pasta de projeto
setupPerfil(app, db, preferencias); // questionário e preferências
setupDiagnostico(app, { db, provedores, raiz: BASE, asyncRoute }); // relatório de erro (Configurações > Geral)
// diagnóstico com conferências de verdade; o teste da IA é um pedido mínimo à IA conectada, pelos mesmos modelos do chat
setupVerificacoes(app, {
  db, dataDir: DATA_DIR, asyncRoute, temConexao: () => provedores.temAlgumaChave(),
  async testarIA() {
    const plano = await orquestrador.planejar(classificar('oi'), { modo: 'rapido', tamanho: 50, reserva: [] });
    if (!plano.principal.length) return { ok: false, erro: 'nenhum modelo disponível' };
    const inicio = Date.now();
    const r = await completar(router, { cadeia: plano.principal, messages: [{ role: 'user', content: 'Responda só com a palavra: ok' }], temperature: 0, tempoLimite: 30_000 });
    return { ok: Boolean(r.texto.trim()), modelo: r.modelo, ms: Date.now() - inicio };
  },
});

// ---------- Arquivos estáticos ----------
app.use('/images', express.static(IMAGES_DIR, { maxAge: '30d', immutable: true }));
app.get('/favicon.ico', (_req, res) => res.sendFile(path.join(DIST, 'gyde.ico'), { maxAge: 0 }));
// interface já compilada pelo Vite (npm run build). Arquivos com hash no nome podem ficar em cache por muito tempo.
app.use('/assets', express.static(path.join(DIST, 'assets'), { maxAge: '1y', immutable: true }));
// imagem, estilo e fonte de outro site nunca carregam na tela do Gyde, nem por HTML escrito numa resposta: avisariam o site de fora
app.use(express.static(DIST, { setHeaders: (res) => { res.setHeader('Content-Security-Policy', "img-src 'self' data: blob:; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:"); } }));
app.get('/', (_req, res) => res.status(503).type('text').send('A interface do Gyde ainda não foi gerada. Rode: npm run build (o app de desktop já vem com ela gerada).'));

app.use((err: ErroGyde, req: Request, res: Response, _next: NextFunction) => {
  const status = err.status || 500;
  if (status >= 500) registrarErro(err, `${req.method} ${req.path}`); // 502/503 são do provedor de IA: entram no relatório, não no console
  if (status >= 500 && status !== 502 && status !== 503) console.error(err);
  if (res.headersSent) return res.end();
  res.status(status).json({ error: status === 413 ? 'Os anexos somam mais de 30 MB. Mande menos arquivos de cada vez.' : err.message || 'Erro interno.' });
});

// PORT=0: o sistema escolhe uma porta livre na hora (os testes usam isso, sem corrida entre "achar porta" e "escutar");
// a linha "Gyde rodando em ..." diz qual foi
const servidorHttp = app.listen(PORT, '127.0.0.1', () => {
  const endereco = servidorHttp.address();
  console.log(`\n  Gyde rodando em http://127.0.0.1:${typeof endereco === 'object' && endereco ? endereco.port : PORT}`);
  console.log(`  FreeLLMAPI: ${ROUTER_URL}  |  chave: ${provedores.temChave() ? 'configurada' : 'FALTANDO (cole em Configurações > IA e modelos)'}`);
  console.log(`  IA: modo ${process.env.GYDE_MODO_IA || 'auto'}  |  offline: Ollama ${OLLAMA_MODELO}\n`);
  void busca.completarIndice(); // só agora, em segundo plano: não atrasa a abertura
  agendarCopiaDiaria(path.join(DATA_DIR, 'chat.db'), PASTA_COPIAS);
});
