// Avaliação dos modelos nas tarefas do Gyde, com chamadas reais e correção automática, pelo MESMO caminho do app: as
// instruções, o filtro do texto, o streaming e os prazos são os do orquestrador. Assim a nota vale para o uso de verdade.
// Quem não responde (erro ou demora) é contado à parte: não é erro do modelo, é indisponibilidade naquela hora. No limite de
// pedidos por minuto o modelo descansa e tenta de novo: quem acabou com a cota foi a medição.
// Amostra pequena: serve para comparar, não para ranking geral.
//   node ferramentas/avaliar-modelos.mjs [--provedor nvidia] [--modelos a,b] [--tarefas id,categoria] [--repeticoes 2]
//        [--por-minuto 30] [--por-modelo 2] [--juntos 6] [--env caminho/.env] [--saida arquivo.json]
//   node ferramentas/avaliar-modelos.mjs [--provedor nvidia] --listar     só os nomes que a chave enxerga
// Sem --provedor, vai pelo FreeLLMAPI. Com ele, direto no provedor, e o modelo fica gravado como "<provedor>:<modelo>".
// As tarefas estão em avaliacao-tarefas.mjs. Depois: node ferramentas/gerar-medicoes.mjs (grava o que o orquestrador usa).
import { writeFileSync } from 'node:fs';
import { arg, espera, lerEnv, limparErro, mediana } from './ambiente.mjs';
import { TAREFAS } from './avaliacao-tarefas.mjs';
import { criarProvedores } from '../pacotes/servidor/provedores.ts';
import { criarOrquestrador, MAX_SIMULTANEAS } from '../pacotes/servidor/ia/orquestrador.ts';
import { classificar } from '../pacotes/servidor/ia/classificar.ts';
import { sistemaDoChat } from '../pacotes/servidor/ia/prompts.ts';
import { chaveDe } from '../pacotes/servidor/ia/chaves.ts';
import { PROVEDORES_GRATIS } from '../pacotes/servidor/ia/provedores-gratis.ts';
import { completar } from '../pacotes/servidor/motor.ts';

const env = lerEnv();
const PROVEDOR = arg('provedor', null) ? PROVEDORES_GRATIS.find((p) => p.id === arg('provedor', '')) : null;
if (arg('provedor', null) && !PROVEDOR) { console.error(`Provedor desconhecido. Use: ${PROVEDORES_GRATIS.map((p) => p.id).join(', ')}`); process.exit(1); }
for (const [k, v] of Object.entries(env)) if (/(KEY|TOKEN)$/.test(k)) process.env[k] = v; // o provedor lê a chave daqui, e o filtro esconde o valor exato
const RAIZ_FREELLMAPI = (env.FREELLMAPI_URL || 'http://127.0.0.1:31415').replace(/\/v1\/?$/, '');
const BASE = PROVEDOR ? PROVEDOR.url : `${RAIZ_FREELLMAPI}/v1`;
const CHAVE = PROVEDOR ? chaveDe(PROVEDOR.chaveEnv) : env.FREELLMAPI_KEY;
if (!CHAVE) { console.error(`${PROVEDOR ? PROVEDOR.chaveEnv : 'FREELLMAPI_KEY'} não está no .env.`); process.exit(1); }

const listar = async () => {
  const r = await fetch(`${BASE}/models`, { headers: { Authorization: `Bearer ${CHAVE}` }, signal: AbortSignal.timeout(20_000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error(limparErro(`HTTP ${r.status}: ${JSON.stringify(j).slice(0, 300)}`)); process.exit(1); }
  return (j.data ?? []).filter((m) => m.available !== false).map((m) => m.id).sort();
};
if (process.argv.includes('--listar')) { console.log((await listar()).join('\n')); process.exit(0); }

const MODELOS = arg('modelos', null)?.split(',') ?? await listar();
const SO_TAREFAS = arg('tarefas', null)?.split(',');
const LISTA = SO_TAREFAS ? TAREFAS.filter((t) => SO_TAREFAS.includes(t.id) || SO_TAREFAS.includes(t.categoria)) : TAREFAS;
const REPETICOES = Number(arg('repeticoes', '1'));
const POR_MINUTO = Number(arg('por-minuto', '20')); // chamadas começadas por minuto, somando todos os modelos: a cota grátis é por conta
const POR_MODELO = Number(arg('por-modelo', '0')); // e por modelo, quando o provedor limita assim (Mistral: 2)
const JUNTOS = Math.min(Number(arg('juntos', '6')), MAX_SIMULTANEAS); // ao mesmo tempo, nunca duas do mesmo modelo; mais que isso ficaria na fila do app e estragaria o tempo medido
const SAIDA = arg('saida', null);
const PRAZO_TOTAL = 150_000;
const DESISTE = 4; // sem responder tantas vezes seguidas, o resto da rodada conta como sem resposta
const DESCANSO = 60_000; // no limite por minuto; depois de tantos descansos seguidos (DESISTE), a cota do dia acabou e o resto fica sem medir

const erros = new Map(); // modelo → motivo da última recusa (limite, tamanho, indisponivel...), contado por quem fez a chamada
const desempenho = { observar: (o) => erros.set(o.modelo, o.tipo ?? null), decisao: () => {} };
const extras = PROVEDOR ? [{ id: PROVEDOR.id, url: PROVEDOR.url, chaveEnv: PROVEDOR.chaveEnv, modelos: [] }] : [];
const provedores = criarProvedores({ routerUrl: PROVEDOR ? 'http://127.0.0.1:9' : RAIZ_FREELLMAPI, routerKey: PROVEDOR ? 'freellmapi-desligado' : CHAVE, ollamaUrl: 'http://127.0.0.1:1', ollamaModelo: 'nenhum', modo: 'online', desempenho, extras });
const orquestrador = criarOrquestrador({ router: provedores.router, provedores, desempenho });
const nome = (modelo) => (PROVEDOR ? `${PROVEDOR.id}:${modelo}` : modelo);

const textoDe = (m) => (typeof m.content === 'string' ? m.content : m.content.find((p) => p.type === 'text')?.text ?? '');
async function responder(id, t) {
  const inicio = Date.now(), signal = AbortSignal.timeout(PRAZO_TOTAL);
  if (t.chamada) {
    const r = await completar(provedores.router, { cadeia: [id], messages: t.mensagens, signal, ...t.chamada });
    return { texto: r.texto, via: r.modelo, ms: Date.now() - inicio, total: Date.now() - inicio };
  }
  const ultima = t.mensagens.at(-1);
  const classificacao = classificar(textoDe(ultima), { comImagem: Array.isArray(ultima.content) });
  let primeiro = null; // o que a pessoa espera: até o primeiro texto aparecer
  const r = await orquestrador.executar({ estrategia: 'direta', motivo: 'medição', principal: [id], apoio: [], categorias: [t.categoria], classificacao }, {
    mensagens: [{ role: 'system', content: sistemaDoChat({ tarefa: classificacao.tarefa, extras: [] }) }, ...t.mensagens],
    signal, aoEscrever: () => { primeiro ??= Date.now() - inicio; },
  });
  return { texto: r.texto, via: r.modelo, ms: primeiro, total: Date.now() - inicio };
}

const resultados = [];
const gravar = () => { if (SAIDA) writeFileSync(SAIDA, `${JSON.stringify({ em: new Date().toISOString(), repeticoes: REPETICOES, modelos: MODELOS.map(nome), tarefas: LISTA.map(({ id, categoria }) => ({ id, categoria })), resultados }, null, 1)}\n`); };
function anotar({ modelo, t }, r) {
  const nota = r.erro ? { ok: false, motivo: r.erro } : t.corrigir(r.texto);
  resultados.push({
    modelo: nome(modelo), tarefa: t.id, categoria: t.categoria, ok: nota.ok, motivo: nota.motivo, via: r.via ? (PROVEDOR ? `${PROVEDOR.id}/${r.via}` : r.via) : null,
    ms: r.ms, total: r.total ?? null, erro: Boolean(r.erro), ...(r.erro ? { tipo: r.tipo ?? null } : nota.ok ? {} : { texto: r.texto.slice(0, 4000) }),
  });
  gravar();
  console.log(`${nota.ok ? 'OK   ' : r.erro ? 'MUDO ' : 'ERROU'} ${modelo.padEnd(38)} ${t.id.padEnd(24)} ${String(r.ms).padStart(6)} ms  ${nota.motivo.slice(0, 110)}`);
}

let proxima = 0;
const minhaVez = () => { const agora = Date.now(), quando = Math.max(agora, proxima); proxima = quando + 60_000 / POR_MINUTO; return espera(quando - agora); };
const pedidos = [];
for (let n = 0; n < REPETICOES; n++) for (const t of LISTA) for (const modelo of MODELOS) pedidos.push({ modelo, t });
const ocupados = new Set(), mudas = new Map(), limites = new Map(), volta = new Map();

function semCota(p) {
  const vezes = (limites.get(p.modelo) ?? 0) + 1;
  limites.set(p.modelo, vezes);
  volta.set(p.modelo, Date.now() + DESCANSO);
  if (vezes <= DESISTE) return void pedidos.unshift(p);
  const fora = pedidos.filter((x) => x.modelo === p.modelo).length + 1;
  pedidos.splice(0, pedidos.length, ...pedidos.filter((x) => x.modelo !== p.modelo));
  console.log(`COTA  ${p.modelo.padEnd(38)} acabou a cota: ${fora} tarefas ficaram sem medir`);
}

async function trabalhar() {
  while (pedidos.length) {
    const i = pedidos.findIndex((p) => !ocupados.has(p.modelo) && (volta.get(p.modelo) ?? 0) <= Date.now());
    if (i < 0) { await espera(200); continue; }
    const [p] = pedidos.splice(i, 1);
    if ((mudas.get(p.modelo) ?? 0) >= DESISTE) { anotar(p, { erro: `pulado: ${DESISTE} vezes seguidas sem responder`, ms: 0 }); continue; }
    ocupados.add(p.modelo);
    await minhaVez();
    const inicio = Date.now(), id = nome(p.modelo);
    erros.delete(id);
    const r = await responder(id, p.t).catch((e) => ({ erro: limparErro(e.message).slice(0, 160), tipo: erros.get(id), ms: Date.now() - inicio }));
    ocupados.delete(p.modelo);
    if (POR_MODELO) volta.set(p.modelo, inicio + 60_000 / POR_MODELO);
    if (r.erro && r.tipo === 'limite') { semCota(p); continue; }
    limites.delete(p.modelo);
    mudas.set(p.modelo, r.erro ? (mudas.get(p.modelo) ?? 0) + 1 : 0);
    anotar(p, r);
  }
}
await Promise.all(Array.from({ length: Math.min(JUNTOS, MODELOS.length) }, trabalhar));
gravar();

console.log('\nResumo por modelo (acertos / respondidas, tempo mediano até o primeiro texto):');
for (const modelo of MODELOS) {
  const rs = resultados.filter((r) => r.modelo === nome(modelo)), respondidas = rs.filter((r) => !r.erro);
  const erradas = [...new Set(respondidas.filter((r) => !r.ok).map((r) => r.tarefa))];
  console.log(`${modelo.padEnd(38)} ${respondidas.filter((r) => r.ok).length}/${respondidas.length} (${rs.length - respondidas.length} sem resposta)  ${mediana(respondidas.map((r) => r.ms)) ?? '-'} ms  ${respondidas[0]?.via ?? ''}${erradas.length ? `  errou: ${erradas.join(', ')}` : ''}`);
}
