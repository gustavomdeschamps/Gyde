// Conectar IA: chaves dos provedores grátis (NVIDIA, Google, Groq, OpenRouter), direto, sem o FreeLLMAPI.
// - Testar chave faz uma chamada de verdade, de 1 token: a lista de modelos da NVIDIA abre até sem chave, então ela não prova nada.
// - A chave vai para o .env deste computador e nunca volta para a tela.
// - O roteador usa a lista de modelos AO VIVO de cada provedor: modelo que sumiu sai da fila sozinho.
import type { Express, Response } from 'express';
import { comoErro, type AsyncRoute } from '../tipos.ts';
import * as C from '../../compartilhado/contratos.ts';
import { responder } from '../contratos-servidor.ts';
import { redigir } from '../seguranca.ts';
import { maiuscula, semVariante, type ProvedorExtraLido } from './adaptadores.ts';
import { aceitarChave, chaveDe, chavesDe, deLado, foiRecusada, recusarChave, recusouChave } from './chaves.ts';
import type { Medicoes } from './catalogo.ts';
import { AVISO_IDADE, PROVEDORES_GRATIS, urlDe, type ProvedorGratis } from './provedores-gratis.ts';

const VALE_LISTA = 10 * 60_000;
const PRAZO_TESTE = 15_000; // por modelo; são até 3
// o que não é modelo de conversa (embeddings, moderação, voz, imagem...) nunca entra na fila
const NAO_CONVERSA = /(embed|guard|safety|moderation|whisper|tts|transcri|ocr|parse|reward|clip|translate|live|audio|image|vision-detector|fim|rerank|retriever)/i;

export interface ResultadoTeste { ok: boolean; mensagem: string; modelo?: string }

export function criarConexoes({ medicoes, buscar = fetch }: { medicoes: Medicoes; buscar?: typeof fetch }) {
  const aoVivo = new Map<string, { modelos: string[] | null; em: number }>();
  const naTela = PROVEDORES_GRATIS.filter((p) => p.naTela);
  const conectados = () => naTela.filter((p) => chavesDe(p.chaveEnv).length > 0);
  const recusada = (p: ProvedorGratis) => chavesDe(p.chaveEnv).length > 0 && chavesDe(p.chaveEnv).every(deLado); // só por um tempo: a recusa pode ter sido passageira
  const medidosDe = (p: ProvedorGratis) => Object.keys(medicoes.modelos).filter((id) => id.startsWith(`${p.id}:`)).map((id) => id.slice(p.id.length + 1));

  async function listar(p: ProvedorGratis, chave = chaveDe(p.chaveEnv)): Promise<string[] | null> {
    try {
      const r = await buscar(`${urlDe(p)}/models`, { headers: { Authorization: `Bearer ${chave}` }, signal: AbortSignal.timeout(10_000) });
      if (!r.ok) return null;
      const j = await r.json() as { data?: { id: string }[] };
      return (j.data ?? []).map((m) => m.id.replace(/^models\//, '')).filter((m) => !p.soModelos || p.soModelos.test(m));
    } catch { return null; }
  }

  // Lista ao vivo de quem está conectado, no máximo a cada 10 minutos. Sem resposta do provedor: fica a última.
  async function atualizar() {
    await Promise.all(conectados().map(async (p) => {
      const atual = aoVivo.get(p.id);
      if (atual && Date.now() - atual.em < VALE_LISTA) return;
      const modelos = await listar(p);
      aoVivo.set(p.id, { modelos: modelos ?? atual?.modelos ?? null, em: Date.now() });
    }));
  }

  // Modelos que entram na fila: os medidos que o provedor ainda oferece. Se todos sumirem, os de conversa que ele oferece agora.
  function modelosDe(p: ProvedorGratis): string[] {
    const vivos = aoVivo.get(p.id)?.modelos ?? null;
    const medidos = medidosDe(p);
    if (!vivos) return medidos;
    const ficam = medidos.filter((m) => vivos.includes(semVariante(m)));
    return ficam.length ? ficam : vivos.filter((m) => !NAO_CONVERSA.test(m)).slice(0, 4);
  }

  // Empresa que recusou todas as chaves só gastaria tempo na fila. Sozinha, fica: é o erro dela que explica o que fazer.
  const naFila = () => { const boas = conectados().filter((p) => !recusada(p)); return boas.length || process.env.FREELLMAPI_KEY ? boas : conectados(); };
  const extras = (): ProvedorExtraLido[] => naFila().map((p) => ({ id: p.id, url: urlDe(p), chaveEnv: p.chaveEnv, modelos: modelosDe(p).map((id) => ({ id, ...(p.leImagens?.test(id) ? { visao: true } : {}) })) }));

  // tempo médio nas medições (sem medição, vai para o fim da fila do teste)
  const rapidez = (p: ProvedorGratis, modelo: string) => {
    const ms = Object.values(medicoes.modelos[`${p.id}:${modelo}`]?.categorias ?? {}).flatMap((c) => c.ms ?? []);
    return ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : Number.MAX_SAFE_INTEGER;
  };

  // Chamada de 1 token com a chave: a única prova de que ela funciona. Do modelo mais rápido para o mais lento: um
  // modelo travado passa a vez, em vez de reprovar uma chave boa.
  async function testar(p: ProvedorGratis, chave: string): Promise<ResultadoTeste> {
    if (!p.formatoChave.test(chave)) {
      return { ok: false, mensagem: p.prefixo ? `Isso não parece uma chave ${p.de}: ela começa com "${p.prefixo}"${p.prefixoAntigo ? ` (as mais antigas, com "${p.prefixoAntigo}")` : ''}. Copie a chave inteira, sem espaços.` : `Isso não parece uma chave ${p.de}.` };
    }
    const vivos = await listar(p, chave);
    const medidos = [...new Set(medidosDe(p).map(semVariante))].filter((m) => !vivos || vivos.includes(m)).sort((a, b) => rapidez(p, a) - rapidez(p, b));
    const tentar = [...new Set([...medidos, ...(vivos ?? []).filter((m) => !NAO_CONVERSA.test(m))])].slice(0, 3);
    if (!tentar.length) return { ok: false, mensagem: `Não consegui falar com ${p.artigo}. Confira a internet e tente de novo.` };
    let ultimo = '';
    for (const modelo of tentar) {
      let r: globalThis.Response;
      try {
        r = await buscar(`${urlDe(p)}/chat/completions`, {
          method: 'POST', signal: AbortSignal.timeout(PRAZO_TESTE),
          headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: modelo, max_tokens: 1, messages: [{ role: 'user', content: 'Responda só: ok' }] }),
        });
      } catch (e) {
        if (comoErro(e).name !== 'TimeoutError') return { ok: false, mensagem: `Não consegui falar com ${p.artigo}. Confira a internet e tente de novo.` };
        ultimo = `${maiuscula(p.artigo)} demorou demais para responder.`;
        continue;
      }
      if (r.ok || r.status === 429) aceitarChave(chave);
      if (r.ok) return { ok: true, mensagem: `Funcionou! O Gyde já pode usar ${p.artigo}.`, modelo };
      const corpo = redigir(await r.text().catch(() => ''));
      if (r.status === 429) return { ok: true, mensagem: `A chave funciona. ${maiuscula(p.artigo)} disse que o limite deste minuto acabou: o Gyde espera e usa quando liberar.`, modelo };
      if (recusouChave(r.status, corpo)) {
        recusarChave(p.chaveEnv, chave);
        return { ok: false, mensagem: `${maiuscula(p.artigo)} recusou essa chave. Confira se copiou ela inteira, sem espaços, ou crie uma nova no site.${p.dicaRecusa ? ` ${p.dicaRecusa}` : ''}` };
      }
      ultimo = `${maiuscula(p.artigo)} respondeu com erro ${r.status}.`; // modelo fora do ar ou que sumiu: tenta o próximo
    }
    return { ok: false, mensagem: `${ultimo} A chave pode estar certa, mas o serviço não respondeu agora. Tente de novo em alguns minutos.` };
  }

  function estado() {
    return {
      avisoIdade: AVISO_IDADE,
      provedores: naTela.map((p) => ({ id: p.id, nome: p.nome, artigo: p.artigo, de: p.de, papel: p.papel, descricao: p.descricao, avisos: p.avisos, linkChave: p.linkChave, prefixo: p.prefixo, conectado: chavesDe(p.chaveEnv).length > 0, chaves: chavesDe(p.chaveEnv).length, recusadas: chavesDe(p.chaveEnv).filter(foiRecusada).length })),
      freellmapi: Boolean(process.env.FREELLMAPI_KEY),
    };
  }

  /** Confere todas as chaves salvas ao mesmo tempo (botão "Testar de novo"). */
  async function testarSalvas(p: ProvedorGratis): Promise<ResultadoTeste> {
    const rs = await Promise.all(chavesDe(p.chaveEnv).map((c) => testar(p, c)));
    const boas = rs.filter((r) => r.ok);
    if (rs.length < 2 || !boas.length) return rs[0]!;
    return { ok: true, mensagem: boas.length === rs.length ? `As ${rs.length} chaves funcionam.` : `${boas.length} de ${rs.length} chaves ${boas.length === 1 ? 'funciona' : 'funcionam'} agora.` };
  }

  return { atualizar, extras, testar, testarSalvas, estado, ids: () => conectados().map((p) => p.id), conectados };
}
export type Conexoes = ReturnType<typeof criarConexoes>;


export function setupConexoes(app: Express, { conexoes, gravarNoEnv, asyncRoute, aoMudar }: {
  conexoes: Conexoes; gravarNoEnv: (pares: Record<string, string | null>) => void; asyncRoute: AsyncRoute; aoMudar: () => void;
}) {
  const soPessoal = (res: Response) => {
    if (process.env.GYDE_MODE !== 'publico') return true;
    res.status(403).json({ error: 'Neste Gyde, quem conecta a IA é quem cuida do servidor.' });
    return false;
  };
  const provedor = (id: string) => PROVEDORES_GRATIS.find((p) => p.naTela && p.id === id);

  app.get('/api/ia/conexoes', (_req, res) => responder(res, C.Conexoes, conexoes.estado()));

  // Testa e, se funcionar, salva (a segunda em diante fica de reserva). Com "chave" vazia, testa as que já estão salvas.
  app.post('/api/ia/conexoes/:id/testar', asyncRoute(async (req, res) => {
    if (!soPessoal(res)) return;
    const p = provedor(String(req.params.id));
    if (!p) return res.status(404).json({ error: 'Provedor desconhecido.' });
    const nova = String(req.body?.chave ?? '').trim();
    if (!nova && !chavesDe(p.chaveEnv).length) return res.status(400).json({ error: 'Cole a chave no campo antes de testar.' });
    const r = nova ? await conexoes.testar(p, nova) : await conexoes.testarSalvas(p);
    if (r.ok && nova) { gravarNoEnv({ [p.chaveEnv]: [...new Set([...chavesDe(p.chaveEnv), nova])].join(',') }); aoMudar(); }
    responder(res, C.ResultadoTesteChave, { ok: r.ok, mensagem: r.mensagem, conexoes: conexoes.estado() });
  }));

  app.delete('/api/ia/conexoes/:id', (req, res) => {
    if (!soPessoal(res)) return;
    const p = provedor(String(req.params.id));
    if (!p) return res.status(404).json({ error: 'Provedor desconhecido.' });
    gravarNoEnv({ [p.chaveEnv]: null });
    aoMudar();
    responder(res, C.Conexoes, conexoes.estado());
  });
}
