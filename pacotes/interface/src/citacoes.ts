// O [1] do texto vira link para a página 1 da pesquisa (nunca um endereço escrito pelo modelo). Dentro de código ou de
// fórmula, [1] é outra coisa e fica como está.
import { FORMULA } from './formulas.ts';
import { escaparHtml } from './util.ts';

export interface PaginaCitada { id: number; titulo: string; url: string }

const CODIGO = '```[\\s\\S]*?(?:```|$)|~~~[\\s\\S]*?(?:~~~|$)|``[^\\n]*?``|`[^`\\n]*`';
const CITACAO = new RegExp(`${CODIGO}|${FORMULA}|\\[(?<n>\\d{1,2})\\](?![(:])`, 'gu');

export function comCitacoes(texto: string, fontes: PaginaCitada[]): string {
  if (!fontes.length) return texto;
  return texto.replace(CITACAO, (tudo: string, ...resto: unknown[]) => {
    const { n } = resto.at(-1) as { n?: string };
    const f = fontes.find((x) => x.id === Number(n));
    return f ? `<a class="cita" href="${escaparHtml(f.url)}" title="${escaparHtml(f.titulo)}" target="_blank" rel="noopener noreferrer">${n}</a>` : tudo;
  });
}
