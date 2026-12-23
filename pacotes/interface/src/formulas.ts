// Fórmulas das respostas ($x^2$, $$...$$, \( \), \[ \], \ce{H2O}) em MathML, que o próprio navegador desenha.
// As regras de onde uma fórmula começa e termina foram adaptadas do chat-ui da Hugging Face (Apache-2.0, veja
// LICENCAS-DE-TERCEIROS.md); as de dinheiro (R$ 10, US$ 5) são daqui.
import type { MarkedExtension, Tokens } from 'marked';
import { createSubscriber } from 'svelte/reactivity';
import { escaparHtml } from './util.ts';

const BLOCO = String.raw`\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]`;
// $x$ fica na mesma linha e colado nos cifrões; "$5 a $10" e "$5 e US$ 7" são preço
const LINHA = String.raw`\\\(([\s\S]+?)\\\)|(?<!\b(?:R|US))\$(?=[^\s$])(?!\d[^$\n]*\b(?:R|US)\$)((?:\\.|[^$\\\n])+)(?<!\s)\$(?![\d\p{L}])`;
/** Acha as fórmulas de um texto inteiro. Grupos 1 e 2: em destaque; 3 e 4: no meio da frase. */
export const FORMULA = `${BLOCO}|${LINHA}`;

const NO_COMECO = new RegExp(`^(?:${FORMULA})`, 'u');
const EM_DESTAQUE = new RegExp(`^ {0,3}(?:${BLOCO})[ \\t]*(?:\\n|$)`);

// O Temml é grande (210 KB) e a maioria das respostas não tem fórmula: só é carregado quando aparece um sinal de uma.
const TALVEZ_FORMULA = /(?<!\b(?:R|US))\$[^\s\d]|\$\d[^\n]*\$|\\[([]/;
let temml: typeof import('temml').default | undefined;
let carga: Promise<void> | undefined;
let terminou = false;

/** Devolve a espera se ainda faltar carregar algo para desenhar as fórmulas deste texto. */
export function carregarFormulas(texto: string): Promise<void> | undefined {
  if (terminou || !TALVEZ_FORMULA.test(texto)) return undefined;
  // sem o Temml, as fórmulas ficam como texto; não tenta de novo, para não repetir a falha a cada pedaço que chega
  carga ??= import('temml').then((m) => { temml = m.default; }, () => {}).then(() => { terminou = true; });
  return carga;
}
const aoCarregar = createSubscriber((redesenhar) => { void carga?.then(redesenhar); });
/** Para quem desenha na tela: o Svelte chama de novo quando as fórmulas deste texto puderem ser desenhadas. */
export function acompanharFormulas(texto: string): void { if (carregarFormulas(texto)) aoCarregar(); }

function desenhar(tex: string, displayMode: boolean): string | undefined {
  if (!temml) return undefined;
  try {
    // em LaTeX, % sem barra é comentário e apagaria o resto da conta ("15% de 200")
    const mathml = temml.renderToString(tex.replace(/(?<!\\)%/g, '\\%'), { displayMode, throwOnError: true });
    return displayMode ? `<span class="formula-bloco">${mathml}</span>` : mathml;
  } catch { return undefined; } // o modelo escreveu a fórmula errada
}

function ler(type: string, regra: RegExp, texto: string): Tokens.Generic | undefined {
  const m = regra.exec(texto);
  if (!m) return undefined;
  const destaque = m[1] ?? m[2];
  const tex = (destaque ?? m[3] ?? m[4] ?? '').trim();
  if (/\n\s*\n/.test(m[0]) && !desenhar(tex, true)) return undefined; // dois $$ soltos, cada um num parágrafo
  return { type, raw: m[0], tex, destaque: destaque !== undefined };
}
// errada, a fórmula aparece como o modelo escreveu
const formulaOuTexto = ({ raw, tex, destaque }: Tokens.Generic): string => desenhar(tex, destaque) ?? escaparHtml(raw.trim());

/** Extensão do marked: `marked.use(formulas)`. */
export const formulas: MarkedExtension = {
  extensions: [
    {
      name: 'formulaBloco', level: 'block',
      // só no começo de uma linha: no meio dela o marked cortaria o parágrafo dentro de um `código`
      start: (texto) => { const i = texto.search(/\n {0,3}(?:\$\$|\\\[)/); return i < 0 ? i : i + 1; },
      tokenizer: (texto) => ler('formulaBloco', EM_DESTAQUE, texto),
      renderer(token) { const html = formulaOuTexto(token); return html.startsWith('<') ? html : `<p>${html}</p>`; },
    },
    {
      name: 'formulaLinha', level: 'inline',
      start: (texto) => texto.search(/(?:\b(?:R|US))?\$|\\[([]/),
      tokenizer(texto) {
        const formula = ler('formulaLinha', NO_COMECO, texto);
        if (formula) return formula;
        // R$, US$ e $$ sem par saem inteiros como texto, para o último cifrão não abrir uma fórmula
        const solto = /^(?:(?:R|US)\$|\$\$)/.exec(texto)?.[0];
        return solto ? { type: 'text', raw: solto, text: solto } : undefined;
      },
      renderer: formulaOuTexto,
    },
  ],
};
