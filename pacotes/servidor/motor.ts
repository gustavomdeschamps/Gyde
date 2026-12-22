// Motor do Gyde: cada modo usa uma cadeia dos melhores modelos do FreeLLMAPI para programar.
// Atenção: os nomes são apelidos do FreeLLMAPI; quem responde de fato vem no cabeçalho x-routed-via
// (ex.: "claude-sonnet-4-5" foi atendido pelo Qwen 3.8 via Groq nos testes). A tela mostra o modelo real.
// No modo offline (provedores.ts) todo nome de modelo vira o modelo local do Ollama.
// Se um modelo falhar (fora do ar, cota, resposta inválida), o próximo assume sem o usuário ver erro.
// Toda cadeia termina em 'auto' para funcionar com qualquer conjunto de chaves que a pessoa tiver no FreeLLMAPI.

import type { ErroGyde, Router, Registro, MensagemIA } from './tipos.ts';
import { comoErro, erroGyde } from './tipos.ts';
import { semVariante } from './ia/adaptadores.ts';

// Ordem medida com ferramentas/avaliar-modelos.mjs (resultados em docs/avaliacao/): qwen3.8-27b e gpt-oss-120b acertaram
// código, correção de bug, explicação sem entregar a resposta e o formato da Forja, em menos de 1 s; os slots
// "claude-*" foram roteados para um modelo que errou código e o formato JSON e levou 13 a 15 s, então ficam de reserva
// no chat. Na Forja os pedidos são grandes (estrutura do projeto, arquivos, histórico): os modelos que passam pelo Groq
// (qwen3.8-27b, gpt-oss-120b) recusam esse tamanho (413/429) e a avaliação da Forja mostrou a ordem original melhor.
export const CADEIAS: Record<string, string[]> = {
  'gyde-1': ['qwen3.8-27b', 'gpt-oss-120b', 'codestral', 'claude-sonnet-4-5', 'auto'],
  'gyde-1-pro': ['gpt-oss-120b', 'qwen3.8-27b', 'fusion', 'claude-opus-4-5', 'auto'],
  agente: ['claude-sonnet-4-5', 'claude-opus-4-5', 'codestral', 'mistral-code', 'qwen3.8-27b', 'gpt-oss-120b', 'auto'],
  util: [process.env.UTIL_MODEL || 'mistral-code', 'qwen3.8-27b', 'auto'],
  // com imagens: só modelos que enxergam (o FreeLLMAPI recusa os que não têm visão e o 'auto' escolhe um que tenha)
  visao: ['qwen3.8-27b', 'gemini-3.8-flash', 'auto'],
  // "Mostrar o erro" num print: o gemini-robotics-er (feito para localização espacial) acertou a região em teste real;
  // o qwen3.8-27b devolveu pixels em vez de porcentagem (a resposta é conferida e recusada)
  apontar: ['gemini-robotics-er-2-preview', 'gemini-3.8-flash', 'qwen3.8-27b', 'auto'],
};

// Modelos que o usuário escolhe pelo nome direto continuam funcionando (cadeia de um modelo + automático).
export const cadeiaDe = (id: string): string[] => CADEIAS[id] || [id, 'auto'];

// Conteúdo da resposta como texto. Alguns provedores (o Mistral, por exemplo) mandam uma lista de partes, com o raciocínio
// separado do texto: fica só o texto.
export function textoDoConteudo(c: unknown): string {
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((p: { type?: string; text?: unknown }) => (p && p.type === 'text' && typeof p.text === 'string' ? p.text : '')).join('');
  return '';
}

// Às vezes o Nemotron (NVIDIA) fecha o raciocínio com </think> e escreve a resposta ali mesmo, no campo do raciocínio, com o
// texto vazio. O que vem depois da marca é a resposta; marca citada entre aspas ou crases é assunto, não o fim.
export function depoisDoRaciocinio(raciocinio: string): string | null {
  const m = /(?<!["'`“‘])<\/think>/.exec(raciocinio);
  return m ? raciocinio.slice(m.index + m[0].length) : null;
}

// Quando a resposta é só código, alguns modelos (Nemotron, na NVIDIA) a escrevem no campo do raciocínio e o texto vem vazio.
// Se o raciocínio termina num bloco de código, esse bloco é a resposta. O resto do raciocínio nunca vai para a tela.
export function codigoNoRaciocinio(raciocinio: string): string {
  const t = `\n${raciocinio.trimEnd()}`;
  const abre = t.endsWith('\n```') ? t.lastIndexOf('\n```', t.length - 5) : -1;
  return abre < 0 ? '' : t.slice(abre + 1);
}

// Chamada sem streaming com troca automática de modelo. Devolve { texto, modelo, cortado }.
// `valida(texto)` pode recusar a resposta (ex.: JSON inválido) para tentar o próximo modelo.
// `max_tokens` inclui o que o modelo gasta raciocinando antes: com limite curto, até um título voltava vazio. Só mude para mais.
export interface PedidoCompletar {
  cadeia: string[]; messages: MensagemIA[]; max_tokens?: number; temperature?: number;
  signal?: AbortSignal; valida?: (texto: string) => boolean; registro?: Registro | undefined; tempoLimite?: number; aoTentar?: () => void; recuperarAcao?: boolean;
}
// Fila vazia: ninguém conectado, ou ninguém que leia a imagem do pedido.
export function semModelo(messages: MensagemIA[]): ErroGyde {
  const comImagem = messages.some((m) => Array.isArray(m.content) && m.content.some((p) => p.type === 'image_url'));
  return erroGyde(comImagem
    ? 'Nenhuma das IAs conectadas lê imagens. Conecte o Google ou o Groq em Configurações > Conectar IA: os dois leem.'
    : 'A IA ainda não está conectada. Abra Configurações > Conectar IA e cole uma chave grátis.', { status: 503, final: true });
}

export async function completar(router: Router, { cadeia, messages, max_tokens = 4000, temperature = 0.2, signal, valida, registro, tempoLimite = 90_000, aoTentar, recuperarAcao }: PedidoCompletar): Promise<{ texto: string; modelo: string; cortado: boolean }> {
  if (!cadeia.length) throw semModelo(messages);
  let ultimoErro = new Error('Nenhum modelo respondeu.');
  for (const model of cadeia) {
    try {
      aoTentar?.();
      // cada tentativa tem prazo próprio: um modelo que trava passa a vez em vez de segurar o pedido para sempre
      const prazo = AbortSignal.timeout(tempoLimite);
      const r = await router('/v1/chat/completions', { method: 'POST', signal: signal ? AbortSignal.any([signal, prazo]) : prazo, registro, recuperarAcao, body: JSON.stringify({ model, messages, max_tokens, temperature }) });
      const j = await r.json() as { usage?: import('./tipos.ts').UsoInformado; choices?: { finish_reason?: string; message?: { content?: unknown; reasoning?: unknown; reasoning_content?: unknown } }[] };
      registro?.tokens(j.usage);
      let texto = textoDoConteudo(j.choices?.[0]?.message?.content);
      // Às vezes a resposta em JSON fica no fim do raciocínio e o texto vem vazio (visto no Groq e na NVIDIA). Quando quem
      // pediu espera JSON (valida), o último objeto do raciocínio vale como resposta; o raciocínio em si nunca vai para a tela.
      const raciocinio = j.choices?.[0]?.message?.reasoning ?? j.choices?.[0]?.message?.reasoning_content;
      if (!texto.trim() && typeof raciocinio === 'string') {
        texto = depoisDoRaciocinio(raciocinio) ?? '';
        const ultimo = valida && !texto.trim() ? extrairJson(raciocinio) : null;
        if (texto.trim()) texto = texto.trim();
        else if (ultimo) texto = JSON.stringify(ultimo);
        else if (!valida && j.choices?.[0]?.finish_reason === 'stop') texto = codigoNoRaciocinio(raciocinio);
      }
      if (!texto.trim()) throw new Error(`${model} respondeu vazio`);
      if (valida && !valida(texto)) throw new Error(`${model} respondeu num formato inválido`);
      return { texto, modelo: r.headers.get('x-routed-via') || semVariante(model), cortado: j.choices?.[0]?.finish_reason === 'length' };
    } catch (e) {
      const err = comoErro(e);
      if (signal?.aborted || err.name === 'AbortError' || err.final || err.status === 429) throw err; // offline ou limite: outro modelo não resolve
      ultimoErro = err;
    }
  }
  throw ultimoErro;
}

// Extrai o último objeto JSON de um texto (aceita ```json, texto em volta e vírgula sobrando).
export function extrairJson(texto: unknown): Record<string, unknown> | null {
  const limpo = String(texto); // cercas ``` fora do objeto não atrapalham; dentro dos textos precisam ficar
  let achado: Record<string, unknown> | null = null, prof = 0, ini = -1, dentroStr = false, esc = false;
  for (let i = 0; i < limpo.length; i++) { // percorre os objetos de nível mais alto e guarda o último que for JSON válido
    const c = limpo[i];
    if (dentroStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') dentroStr = false; continue; }
    if (c === '"' && prof > 0) dentroStr = true;
    else if (c === '{') { if (prof === 0) ini = i; prof++; }
    else if (c === '}' && prof > 0 && --prof === 0) {
      const trecho = limpo.slice(ini, i + 1);
      try { achado = JSON.parse(trecho); } catch { try { achado = JSON.parse(trecho.replace(/,\s*([}\]])/g, '$1')); } catch { /* ignora */ } }
    }
  }
  return achado;
}
