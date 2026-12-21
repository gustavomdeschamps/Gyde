// Diferença linha por linha entre o trecho antigo e o novo de uma mudança da Forja. Função pura, testada com node --test.
import type { Diff, Etapa } from './estado.ts';

export interface LinhaDiff { tipo: 'igual' | 'menos' | 'mais' | 'nota'; texto: string }

// o servidor corta trechos compridos e avisa na última linha (codigo-agente.ts, função corta)
const CORTE = /\n… \(cortado, \d+ caracteres a mais\)$/;
const separar = (t: string) => (t === '' ? [] : t.replace(CORTE, '').split('\n'));
// shortcut: acima disto mostra tudo que saiu e depois tudo que entrou; trocar por Myers se aparecerem trechos maiores
const MAX_COMPARACOES = 1_000_000;

// tabela do maior trecho em comum: comum[i][j] = linhas iguais entre a[i..] e b[j..]
function tabela(a: string[], b: string[]): Uint32Array[] {
  const comum = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    comum[i]![j] = a[i] === b[j] ? comum[i + 1]![j + 1]! + 1 : Math.max(comum[i + 1]![j]!, comum[i]![j + 1]!);
  }
  return comum;
}

function comparar(a: string[], b: string[]): LinhaDiff[] {
  const saida: LinhaDiff[] = [];
  let i = 0, j = 0;
  if (a.length * b.length <= MAX_COMPARACOES) {
    const comum = tabela(a, b);
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { saida.push({ tipo: 'igual', texto: a[i]! }); i++; j++; }
      else if (comum[i + 1]![j]! >= comum[i]![j + 1]!) saida.push({ tipo: 'menos', texto: a[i++]! });
      else saida.push({ tipo: 'mais', texto: b[j++]! });
    }
  }
  while (i < a.length) saida.push({ tipo: 'menos', texto: a[i++]! });
  while (j < b.length) saida.push({ tipo: 'mais', texto: b[j++]! });
  return saida;
}

export function linhasDaMudanca(d: Diff): LinhaDiff[] {
  const antes = String(d.antes ?? ''), depois = String(d.depois ?? d.novo ?? '');
  // arquivo inteiro: a quebra de linha do fim não é uma linha a mais
  const linhas = d.antes === undefined ? separar(depois).map((texto): LinhaDiff => ({ tipo: 'mais', texto })) : comparar(separar(antes), separar(depois));
  if (d.antes === undefined && linhas.at(-1)?.texto === '') linhas.pop();
  return cortada(d) ? [...linhas, { tipo: 'nota', texto: 'Trecho comprido: aqui aparece só o começo.' }] : linhas;
}

const cortada = (d: Diff) => [d.antes, d.depois, d.novo].some((t) => CORTE.test(String(t ?? '')));

/** Mudanças que deram certo num arquivo, na ordem em que a Forja fez. */
export function mudancasDoArquivo(etapas: Etapa[], arquivo: string): Diff[] {
  const limpo = (c: unknown) => String(c ?? '').replaceAll('\\', '/').replace(/^(\.\/)+/, '');
  return etapas.flatMap((e) => (e.tipo === 'acao' && e.estado === 'ok' && e.diff && limpo(e.args.caminho) === limpo(arquivo) ? [e.diff] : []));
}

/** Linhas que entraram e saíram; null quando o trecho veio cortado ou foi reescrito inteiro (aí a conta seria falsa). */
export function contarLinhas(mudancas: Diff[]): { mais: number; menos: number } | null {
  if (!mudancas.length || mudancas.some((d) => cortada(d) || (d.antes === undefined && !d.criado))) return null;
  const linhas = mudancas.flatMap(linhasDaMudanca);
  return { mais: linhas.filter((l) => l.tipo === 'mais').length, menos: linhas.filter((l) => l.tipo === 'menos').length };
}
