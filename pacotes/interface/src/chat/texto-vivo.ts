// O texto da resposta enquanto ele chega: marca de Markdown pela metade não pisca, e o que já está na tela não é
// recriado a cada pedaço (a seleção da pessoa continua, e só o bloco novo entra com movimento).
import { surgir, tempo } from '../movimento.ts';

// uma linha só com marcas ainda não diz o que vai ser: "-" sozinho, por exemplo, viraria título da linha de cima
const SO_MARCAS = /^\s*(?:>\s*)*(?:[-+*_=~`#>|:]+|\d{1,3}[.)]|(?:```|~~~).*)?\s*$/;

// fórmula que abriu e ainda não fechou: espera inteira, senão o código dela apareceria e trocaria pelo desenho. O $ simples
// só conta com \ ou ^ depois, porque também é preço e variável de terminal
const FORMULA_ABERTA = /(?:\$\$(?:(?!\$\$)[\s\S])*|\\\[(?:(?!\\\])[\s\S])*|\\\((?:(?!\\\))[^\n])*|(?<!\$)\$(?=[^\s$\d])[^$\n]*[\\^][^$\n]*)$/;
const FECHADAS = /`[^`\n]*`|\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([^\n]+?\\\)|\$(?=[^\s$])[^$\n]+\$/g;

const semFormulas = (t: string) => t.replace(FECHADAS, (f) => '.'.repeat(f.length)); // o tamanho não muda

/** Markdown que ainda está chegando, ajeitado para a tela. Só mexe no fim; o texto completo passa igual. */
export function textoParcial(texto: string): string {
  const inicio = texto.lastIndexOf('\n') + 1;
  const emCodigo = (texto.slice(0, inicio).match(/^ {0,3}(?:```|~~~)/gm)?.length ?? 0) % 2 === 1;
  if (emCodigo) return /^ {0,3}[`~]{1,2}$/.test(texto.slice(inicio)) ? texto.slice(0, inicio) : texto;
  const paragrafo = texto.lastIndexOf('\n\n') + 1;
  const aberta = semFormulas(texto.slice(paragrafo)).search(FORMULA_ABERTA);
  return ajeitarFim(aberta === -1 ? texto : texto.slice(0, paragrafo + aberta).trimEnd());
}

function ajeitarFim(texto: string): string {
  const inicio = texto.lastIndexOf('\n') + 1;
  const antes = texto.slice(0, inicio), linha = texto.slice(inicio);
  // tabela sem a linha de traços completa apareceria como um texto cheio de barras
  const bloco = texto.lastIndexOf('\n\n') + 1, tabela = semFormulas(texto.slice(bloco)).search(/^\|/m);
  if (tabela !== -1 && !/^\|[\s:|-]*-[\s:|-]*\n/m.test(texto.slice(bloco + tabela))) return texto.slice(0, bloco + tabela);
  // link, código e negrito abertos: o link mostra o rótulo, e os outros dois já aparecem formatados
  let fim = linha.replace(/(!?)\[([^\]]*)\]\([^)\s]*$/, (_, imagem: string, rotulo: string) => (imagem ? '' : rotulo)).replace(/(^|[^*])\*$/, '$1');
  if ((fim.match(/`/g)?.length ?? 0) % 2) fim = fim.endsWith('`') ? fim.slice(0, -1) : `${fim}\``;
  if ((fim.replace(/`[^`]*`/g, '').match(/\*\*/g)?.length ?? 0) % 2) fim = fim.endsWith('**') ? fim.slice(0, -2) : `${fim.trimEnd()}**`;
  return SO_MARCAS.test(fim) ? antes : antes + fim;
}

const BLOCO = /^(P|UL|OL|LI|H[1-6]|DIV|PRE|BLOCKQUOTE|TABLE|TBODY|TR|TD|HR)$/;

/** O último bloco de texto, descendo por listas, tabelas e blocos de código: é onde a resposta está sendo escrita. */
export function fimDoTexto(alvo: Element): Element {
  let el = alvo;
  while (el.lastElementChild && BLOCO.test(el.lastElementChild.tagName)) el = el.lastElementChild;
  return el;
}

// deixa `alvo` com o mesmo conteúdo de `novo` mexendo só no que mudou, que numa resposta chegando é sempre o fim
function igualar(alvo: Node, novo: Node): void {
  const antes = [...alvo.childNodes], depois = [...novo.childNodes];
  let i = 0;
  while (i < antes.length && i < depois.length && antes[i]!.isEqualNode(depois[i]!)) i++;
  const a = antes[i], b = depois[i];
  if (a instanceof Text && b instanceof Text) {
    if (b.data.startsWith(a.data)) a.appendData(b.data.slice(a.length)); else a.data = b.data; // acrescentar não desfaz a seleção
    i++;
  } else if (a instanceof Element && b instanceof Element && a.cloneNode().isEqualNode(b.cloneNode())) { igualar(a, b); i++; }
  for (const no of antes.slice(i)) no.parentNode?.removeChild(no);
  for (const no of depois.slice(i)) {
    alvo.appendChild(no);
    if (no instanceof Element && BLOCO.test(no.tagName)) surgir(no);
  }
}

export function mostrarTexto(alvo: Element, html: string): void {
  const novo = document.createElement('template');
  novo.innerHTML = html;
  // a marca do fim sai antes da comparação, senão o último bloco pareceria sempre diferente
  const marcado = alvo.querySelector('.cursor');
  marcado?.classList.remove('cursor');
  if (marcado?.className === '') marcado.removeAttribute('class');
  igualar(alvo, novo.content);
  if (html) fimDoTexto(alvo).classList.add('cursor');
}

/** A resposta ficou pronta: a estrela do fim do texto brilha uma vez e some. */
export function brilhar(alvo: Element): void {
  const fim = fimDoTexto(alvo);
  if (fim === alvo || !tempo('t3')) return;
  fim.classList.add('cursor');
  fim.animate([{ opacity: 1, transform: 'none' }, { opacity: 1, transform: 'scale(1.7) rotate(45deg)', offset: 0.4 }, { opacity: 0, transform: 'scale(.3) rotate(90deg)' }],
    { duration: tempo('t3') * 1.5, easing: 'ease-in-out', fill: 'forwards', pseudoElement: '::after' }).finished.catch(() => {}).then(() => fim.classList.remove('cursor'));
}
