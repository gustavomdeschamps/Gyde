// O [1] do texto vira link para a página 1 da pesquisa (nunca um endereço escrito pelo modelo). Dentro de código ou de
// fórmula, [1] é outra coisa e fica como está.
import { FORMULA } from './formulas.ts';
import { escaparHtml } from './util.ts';

export interface PaginaCitada { id: number; titulo: string; url: string }

const CODIGO = '```[\\s\\S]*?(?:```|$)|~~~[\\s\\S]*?(?:~~~|$)|``[^\\n]*?``|`[^`\\n]*`';
const CITACAO = new RegExp(`${CODIGO}|${FORMULA}|\\[(?<n>\\d{1,2})\\](?![(:])`, 'gu');

const abreLink = (f: PaginaCitada) => `<a class="cita" href="${escaparHtml(f.url)}" title="${escaparHtml(f.titulo)}" target="_blank" rel="noopener noreferrer">`;

export function comCitacoes(texto: string, fontes: PaginaCitada[]): string {
  if (!fontes.length) return texto;
  return texto.replace(CITACAO, (tudo: string, ...resto: unknown[]) => {
    const { n } = resto.at(-1) as { n?: string };
    const f = fontes.find((x) => x.id === Number(n));
    return f ? `${abreLink(f)}${n}</a>` : tudo;
  });
}

/**
 * HTML escrito na resposta fica sem atributos: com "style" ou com as classes do próprio Gyde, uma resposta (ou uma página
 * pesquisada, por meio dela) poderia cobrir a tela ou imitar os botões. Só passam inteiros os links que comCitacoes montou;
 * imagem, que sem endereço não é nada, sai.
 */
export function semAtributos(html: string, fontes: PaginaCitada[]): string {
  const nossos = new Set(fontes.map(abreLink));
  return html.replace(/<([a-z][a-z0-9-]*)[^>]*>?/gi, (tag: string, nome: string) => (nossos.has(tag) ? tag : /^img$/i.test(nome) ? '' : `<${nome}>`));
}
