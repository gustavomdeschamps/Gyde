// Catálogo de modelos: o perfil técnico de cada um e a escolha da ordem para uma tarefa.
// De onde vem cada dado, sem nota dada à mão:
// - qualidade por categoria: medicoes.json, gerado de avaliações reais (ferramentas/avaliar-modelos.mjs + gerar-medicoes.mjs);
// - contexto e disponibilidade: o próprio provedor (/v1/models);
// - sucesso e tempo recentes: o que este Gyde observa em uso (desempenho.ts).
// Modelo novo: entra pelo FreeLLMAPI ou por modelos-extras.json e, sem medição, é tentado depois dos que já provaram qualidade.
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import type { Router } from '../tipos.ts';
import type { Desempenho } from './desempenho.ts';
import { semVariante, type ProvedorExtraLido } from './adaptadores.ts';

export interface MedicaoCategoria { acertos: number; respondidas: number; semResposta: number; ms: number | null } // semResposta: limite, erro ou demora
export interface MedicaoModelo { via: string[]; categorias: Record<string, MedicaoCategoria> }
export interface Medicoes { em: string | null; modelos: Record<string, MedicaoModelo> }
export type ModoResposta = 'rapido' | 'equilibrado' | 'capricho';

export interface OpcoesCadeia {
  modo?: ModoResposta; tamanho?: number; precisaVisao?: boolean; excluir?: string[]; desligados?: string[];
  max?: number; reserva?: string[]; agora?: number;
}

// quanto o tempo de resposta pesa contra a qualidade medida em cada modo
const PESO_TEMPO: Record<ModoResposta, number> = { rapido: 0.5, equilibrado: 0.25, capricho: 0.05 };
const TEMPO_REFERENCIA = 15_000;
const POR_TOKEN = 3.5; // caracteres por token, estimativa para não mandar um pedido que não cabe no contexto
const SO_RESERVA = new Set(['auto', 'fusion']); // o automático fica no fim da fila; o fusion chama vários modelos por pedido e nunca é escolhido sozinho

export function lerMedicoes(arquivo = path.join(import.meta.dirname, 'medicoes.json')): Medicoes {
  if (!existsSync(arquivo)) return { em: null, modelos: {} };
  try { return JSON.parse(readFileSync(arquivo, 'utf8')) as Medicoes; } catch { return { em: null, modelos: {} }; }
}

// O mesmo modelo chega com nomes diferentes conforme o caminho: "nvidia:poolside/laguna-xs-2.1" (o pedido), "poolside/laguna-xs-2.1"
// (o que o provedor informa), "groq/qwen/qwen3.8-27b" (FreeLLMAPI). Vale o nome do modelo, sem provedor nem dono.
const nomeReal = (id: string) => semVariante(id).toLowerCase().replace(/:free$/, '').replace(/^[a-z][a-z-]*:/, '').split('/').at(-1)!;
export const mesmoModeloReal = (a: string | null | undefined, b: string | null | undefined): boolean => Boolean(a && b && nomeReal(a) === nomeReal(b));

// extras e apenas aceitam função: a tela Conectar IA liga e desliga provedores sem reiniciar o Gyde.
// aoAtualizar: buscar a lista de modelos ao vivo dos provedores diretos antes de montar a fila.
export function criarCatalogo({ router, desempenho, medicoes = lerMedicoes(), extras: extrasDados = [], offline, apenas: apenasDado = null, aoAtualizar }: {
  router: Router; desempenho?: Desempenho; medicoes?: Medicoes; extras?: ProvedorExtraLido[] | (() => ProvedorExtraLido[]); offline?: () => Promise<boolean>;
  apenas?: string[] | null | (() => string[] | null); aoAtualizar?: () => Promise<void>;
}) {
  const listaExtras = () => (typeof extrasDados === 'function' ? extrasDados() : extrasDados);
  const listaApenas = () => (typeof apenasDado === 'function' ? apenasDado() : apenasDado);
  const doProvedor = new Map<string, { contexto: number | null }>();
  let lidoEm = 0;
  let pendente: Promise<void> | null = null;
  const extraDe = (id: string) => { for (const p of listaExtras()) for (const m of p.modelos) if (`${p.id}:${m.id}` === id) return m; return null; };

  // lista do provedor: lida no máximo a cada 5 minutos e sem pedidos repetidos ao mesmo tempo
  async function atualizar(): Promise<void> {
    await aoAtualizar?.().catch(() => {});
    if (listaApenas()) return; // só provedores diretos: a lista do FreeLLMAPI não importa
    return atualizarFreeLLMAPI();
  }
  function atualizarFreeLLMAPI(): Promise<void> {
    if (Date.now() - lidoEm < 5 * 60_000) return Promise.resolve();
    pendente ??= (async () => {
      try {
        if (await offline?.()) { pendente = null; return; } // no modo offline a lista seria a do Ollama, não a dos modelos online
        const r = await router('/v1/models', { signal: AbortSignal.timeout(5000) });
        const j = await r.json() as { data?: { id: string; available?: boolean; context_length?: number; context_window?: number }[] };
        doProvedor.clear();
        for (const m of j.data ?? []) if (m.available !== false) doProvedor.set(m.id, { contexto: m.context_length ?? m.context_window ?? null });
        lidoEm = Date.now();
      } catch { /* sem a lista: segue com a última (ou só com as medições) */ }
      pendente = null;
    })();
    return pendente;
  }

  // "<provedor>:<modelo>" só existe com aquele provedor ligado; os outros nomes são do FreeLLMAPI
  const conhecido = (id: string) => (id.includes(':') ? Boolean(extraDe(id)) : doProvedor.size === 0 || doProvedor.has(semVariante(id)));
  const contextoDe = (id: string) => doProvedor.get(semVariante(id))?.contexto ?? extraDe(id)?.contexto ?? null;
  const medido = (id: string, categorias: string[]) => {
    const m = medicoes.modelos[id];
    let acertos = 0, respondidas = 0, semResposta = 0, msSoma = 0, msN = 0;
    for (const c of categorias) {
      const x = m?.categorias[c];
      if (!x) continue;
      acertos += x.acertos; respondidas += x.respondidas; semResposta += x.semResposta;
      if (x.ms != null) { msSoma += x.ms; msN++; }
    }
    return { acertos, respondidas, semResposta, ms: msN ? msSoma / msN : null };
  };
  const visaoDe = (id: string): boolean | null => {
    const v = medicoes.modelos[id]?.categorias.visao;
    return v?.respondidas ? v.acertos > 0 : extraDe(id)?.visao ?? null;
  };
  // por onde o modelo responde, seja o pedido direto ou pelo FreeLLMAPI: "groq/openai/gpt-oss-20b"
  const rotaDe = (id: string) => { const via = medicoes.modelos[id]?.via; return via?.length === 1 ? via[0]! : semVariante(id); };
  const empresaDe = (id: string): string => /^([^:/]*)[:/]/.exec(rotaDe(id))?.[1] ?? '';

  // Nota para ordenar, não para mostrar: acertos medidos, vezes a chance de o modelo estar disponível, menos o custo do tempo
  // no modo escolhido. Com poucas perguntas na tarefa, pesa também o que ele acertou em todas; sem medição nenhuma vale 0,5.
  function pontuar(id: string, categorias: string[], modo: ModoResposta): number {
    const m = medido(id, categorias), tudo = medido(id, Object.keys(medicoes.modelos[id]?.categorias ?? {}));
    const qualidade = (m.acertos + 4 * (tudo.acertos + 2) / (tudo.respondidas + 4)) / (m.respondidas + 4);
    const tentativas = m.respondidas + m.semResposta;
    const dispMedida = tentativas ? m.respondidas / tentativas : 0.7;
    const visto = desempenho?.estatistica(id);
    const disponibilidade = visto && visto.chamadas >= 3 ? (dispMedida + visto.taxaOk * 2) / 3 : dispMedida;
    const tempo = visto?.ms ?? m.ms;
    return qualidade * (0.4 + 0.6 * disponibilidade) - PESO_TEMPO[modo] * Math.min((tempo ?? TEMPO_REFERENCIA) / TEMPO_REFERENCIA, 1);
  }

  function candidatos() {
    const ids = new Set(Object.keys(medicoes.modelos));
    for (const p of listaExtras()) for (const m of p.modelos) ids.add(`${p.id}:${m.id}`);
    // "apenas": só os modelos de um provedor direto (ex.: medir a Forja só com o Groq), sem FreeLLMAPI nem 'auto'
    const apenas = listaApenas();
    return [...ids].filter((id) => !SO_RESERVA.has(id) && (!apenas || apenas.some((p) => id.startsWith(`${p}:`))));
  }

  // Ordem de modelos para uma tarefa. Termina sempre em 'auto', que funciona com qualquer conjunto de chaves.
  function cadeia(categorias: string[], { modo = 'equilibrado', tamanho = 0, precisaVisao = false, excluir = [], desligados = [], max = 5, reserva = [], agora }: OpcoesCadeia = {}): string[] {
    const fora = { has: (id: string) => desligados.includes(semVariante(id)) || excluir.some((x) => mesmoModeloReal(x, id)) }; // o mesmo modelo por outro provedor também sai
    const cabe = (id: string) => {
      const c = contextoDe(id);
      return c == null || tamanho / POR_TOKEN < c * 0.9;
    };
    const elegivel = (id: string) => !fora.has(id) && conhecido(id) && cabe(id) && (desempenho?.disponivel(id, tamanho, agora) ?? true) && (!precisaVisao || visaoDe(id) === true);
    const provouErrar = (id: string) => { const m = medido(id, categorias); return m.respondidas >= 2 && m.acertos === 0; };
    const direto = (id: string) => Number(id.includes(':'));
    const todos = candidatos().filter(elegivel).filter((id) => !provouErrar(id))
      .map((id) => ({ id, nota: pontuar(id, categorias, modo) }))
      .sort((a, b) => b.nota - a.nota || direto(b.id) - direto(a.id) || a.id.localeCompare(b.id)).map((x) => x.id)
      // de cada modelo, só a versão que foi melhor nesta tarefa; e um caminho só até ele (direto ou FreeLLMAPI)
      .filter((id, i, ids) => ids.findIndex((x) => rotaDe(x) === rotaDe(id)) === i);
    // chave recusada ou queda derruba a empresa inteira: se ela ficaria com todos os lugares, o último é do melhor de outra
    const primeiros = todos.slice(0, max), empresas = new Set(primeiros.map(empresaDe));
    const outra = empresas.size === 1 && max > 1 ? todos.slice(max).find((id) => !empresas.has(empresaDe(id))) : undefined;
    const ordem = outra ? [...primeiros.slice(0, -1), outra] : primeiros;
    // só um provedor e todos descansando: tenta assim mesmo, em vez de desistir sem chamar ninguém
    if (listaApenas()) return ordem.length ? ordem : candidatos().filter((id) => !fora.has(id) && conhecido(id) && cabe(id) && (!precisaVisao || visaoDe(id) === true)).slice(0, max);
    const lista = ordem.length ? ordem : reserva.filter(elegivel);
    return fora.has('auto') ? lista : [...lista, 'auto'];
  }

  // Funções com modelos escolhidos à mão (título, "Mostrar o erro"...): os nomes são do FreeLLMAPI. Sem ele, só vale a reserva,
  // que são os modelos que a pessoa conectou.
  const fixa = (nomes: string[], reserva: string[]): string[] => (listaApenas() ? reserva : [...new Set([...nomes, ...reserva])]);

  // Tudo o que se sabe de um modelo, para a tela "Como o Gyde funciona". `null` = não medido (não é "ruim").
  // As duas versões do mesmo modelo (com e sem raciocínio) aparecem numa linha só, com tudo o que foi medido somado.
  function perfis() {
    const conhecidos = candidatos().filter(conhecido);
    return [...new Set(conhecidos.map(semVariante))].map((id) => {
      const versoes = conhecidos.filter((v) => semVariante(v) === id);
      const categorias: Record<string, { acertos: number; respondidas: number }> = {};
      let acertos = 0, respondidas = 0, semResposta = 0;
      for (const v of versoes) for (const [c, x] of Object.entries(medicoes.modelos[v]?.categorias ?? {})) {
        acertos += x.acertos; respondidas += x.respondidas; semResposta += x.semResposta;
        const y = categorias[c] ?? { acertos: 0, respondidas: 0 };
        categorias[c] = { acertos: y.acertos + x.acertos, respondidas: y.respondidas + x.respondidas };
      }
      return {
        id, contexto: contextoDe(id), visao: versoes.map(visaoDe).find((v) => v !== null) ?? null,
        via: [...new Set(versoes.flatMap((v) => medicoes.modelos[v]?.via ?? []))], acertos, respondidas, semResposta, categorias,
        observado: desempenho?.estatistica(...versoes) ?? null, descansando: desempenho ? !desempenho.disponivel(id) : false,
      };
    });
  }

  return { atualizar, cadeia, fixa, perfis, pontuar, visaoDe, empresaDe, contextoDe, medidoEm: medicoes.em };
}
export type Catalogo = ReturnType<typeof criarCatalogo>;
