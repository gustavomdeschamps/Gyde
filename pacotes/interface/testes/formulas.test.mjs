// Fórmulas nas respostas: o que é fórmula vira MathML; preço, variável de terminal e código ficam como sempre foram.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Marked } from 'marked';

globalThis.window ??= globalThis;
const { formulas, carregarFormulas } = await import('../src/formulas.ts');
const { comCitacoes, semAtributos } = await import('../src/citacoes.ts');
const { textoParaFala } = await import('../src/voz.ts');

const md = new Marked({ gfm: true }, formulas);
const semFormulas = new Marked({ gfm: true });
const mathml = (html) => html.match(/<math[\s\S]*?<\/math>/g) ?? [];
const emDestaque = (html) => (html.match(/<span class="formula-bloco"><math/g) ?? []).length;

test('o Temml só é carregado quando há sinal de fórmula; até lá, o texto aparece como veio', async () => {
  for (const comum of ['Oi, **tudo bem**?', 'Custa R$ 10 ou R$ 20, ou US$5.', 'De $5 em diante']) assert.equal(carregarFormulas(comum), undefined, comum);
  assert.match(md.parse('Se $x$'), /Se \$x\$/);
  const espera = carregarFormulas('começando: $$');
  assert.equal(carregarFormulas('\\(x'), espera, 'carrega uma vez só');
  await espera;
  assert.equal(carregarFormulas('$x$'), undefined, 'depois de carregado, não há o que esperar');
  assert.equal(mathml(md.parse('Se $x$')).length, 1);
});

// [texto, quantas fórmulas no meio da frase, quantas em destaque]
const COM_FORMULA = [
  ['A energia é $E = mc^2$.', 1, 0],
  ['Área: \\(\\pi r^2\\), com $r > 0$', 2, 0],
  ['$$x = \\frac{-b \\pm \\sqrt{\\Delta}}{2a}$$', 0, 1],
  ['Temos:\n$$\nx\n+ 1\n$$\ne pronto.', 0, 1],
  ['\\[\n\\int_0^1 x^2\\,dx = \\frac{1}{3}\n\\]', 0, 1],
  ['No meio $$x^2$$ da frase', 0, 1],
  ['1. Primeiro:\n\n   $$\n   a\n   + b\n   $$\n\n2. Segundo: $c$', 1, 1],
  ['- Item:\n  \\[x\\]\n- Outro', 0, 1],
  ['> Citação com $x$', 1, 0],
  ['**Importante: $x_1$ e $x_2$**', 2, 0],
  ['## Título com $a_1 + b_1$', 1, 0],
  ['| x | y |\n|---|---|\n| $1$ | $x^2$ |', 2, 0],
  ['Reação: $\\ce{2H2 + O2 -> 2H2O}$', 1, 0],
  ['De R$ 10, $x$ é a metade', 1, 0],
  ['R$10, sendo $x$ o desconto', 1, 0],
  ['$\\text{Total} = \\text{R\\$ } 100$', 1, 0],
  ['$$Área = \\frac{base \\times altura}{2}$$', 0, 1],
  ['Se $a < b$ e $b > c$', 2, 0],
];

test('fórmulas: $, $$, \\( \\) e \\[ \\] viram MathML, no meio da frase ou em destaque', () => {
  for (const [texto, linha, destaque] of COM_FORMULA) {
    const html = md.parse(texto);
    assert.equal(emDestaque(html), destaque, `em destaque: ${texto}\n${html}`);
    assert.equal(mathml(html).length, linha + destaque, `total: ${texto}\n${html}`);
    assert.doesNotMatch(html.replace(/<math[\s\S]*?<\/math>/g, ''), /(?<!R)\$|\\[([\])]/, `sobrou sinal de fórmula: ${texto}\n${html}`);
  }
});

const SEM_FORMULA = [
  'Custa R$ 10 ou R$ 20.',
  'R$10 e R$ 20',
  'De R$5 a R$9',
  '**R$10** à vista, 5$ de troco',
  'US$5 e US$ 7, ou $5 a $10',
  '$5 e US$ 7',
  'De $5/$10 por dia, ou $x,$y',
  '\\$5 e \\$10',
  'Defina $HOME e $USER antes. Também $a->b e $c->d.',
  'Use `$x$` e `$$y$$` no código.',
  'Use `$$` para abrir e `$$` para fechar',
  'No regex, `\\[` abre e `\\]` fecha',
  '```\n$$\nx\n$$\n```',
  '```bash\necho $HOME $USER\n```',
  '    $$x$$',
  'Texto\n\n    $$x$$\n\nfim',
  '| Item | Preço |\n|---|---|\n| A | $5 |\n| B | $10 |',
  'Sobrou um $$ no meio da frase',
  '$$ é o número do processo',
  'Sobrou $$ aqui e $x também',
  '[texto](https://exemplo.com/?a=$1&b=$2)',
  'Lista [ ] e (parênteses) comuns',
];

test('fórmulas: preço, variável de terminal, código e cifrão solto saem iguais a antes', () => {
  for (const texto of SEM_FORMULA) assert.equal(md.parse(texto), semFormulas.parse(texto), texto);
});

test('fórmula errada mostra o texto original e o resto da mensagem segue normal', () => {
  for (const ruim of ['$\\naoexiste{x}$', '$\\frac{1}{$', '\\(x^\\)']) {
    const html = md.parse(`Antes ${ruim} depois, **negrito** e $x$.`);
    assert.ok(html.includes(ruim), `${ruim} aparece como foi escrita: ${html}`);
    assert.match(html, /Antes[\s\S]*depois, <strong>negrito<\/strong>/);
    assert.equal(mathml(html).length, 1, 'a fórmula certa continua virando fórmula');
  }
  const bloco = md.parse('Antes\n\n$$\n\\frac{a_1 < b_1}{\n$$\n\ndepois');
  assert.match(bloco, /<p>\$\$\n\\frac\{a_1 &lt; b_1\}\{\n\$\$<\/p>/, 'o destaque errado vira um parágrafo com o texto escapado');
  assert.match(bloco, /<p>depois<\/p>/);
});

test('dois $$ soltos em parágrafos diferentes não engolem o que está no meio', () => {
  const texto = '$$ é o processo atual.\n\n- **um** item\n- outro & mais\n\nNo fim, use\n$$';
  assert.equal(md.parse(texto), semFormulas.parse(texto));
});

test('porcentagem sem barra não apaga o resto da conta', () => {
  assert.match(md.parse('$$15% \\times 200 = 30$$'), /%[\s\S]*30/);
  assert.match(md.parse('$15\\% \\times 200 = 30$'), /%[\s\S]*30/);
});

test('vírgula de número brasileiro fica dentro do número', () => {
  assert.match(md.parse('$x = 3,14$'), /<mn>3,14<\/mn>/);
});

test('fórmula com endereço ou HTML escrito pelo modelo não cria link, imagem nem marcação', () => {
  const html = md.parse('$\\href{javascript:alert(1)}{x}$ e $\\includegraphics{https://exemplo.com/a.png}$ e $\\text{<img src=x>}$');
  assert.doesNotMatch(html, /<a |<img|href=|src="/);
});

test('resposta chegando: nenhum pedaço mostra erro nem uma fórmula que não está no texto final', () => {
  const texto = COM_FORMULA.map(([t]) => t).join('\n\n');
  const finais = mathml(md.parse(texto));
  for (let i = 1; i <= texto.length; i++) {
    const html = md.parse(texto.slice(0, i));
    assert.doesNotMatch(html, /temml-error|merror/);
    const agora = mathml(html);
    assert.deepEqual(agora, finais.slice(0, agora.length), `até o caractere ${i}: ${texto.slice(Math.max(0, i - 40), i)}`);
  }
});

test('citação [1] vira link no texto, nunca dentro de fórmula nem de código', () => {
  const fontes = [{ id: 3, titulo: 'Página "três"', url: 'https://exemplo.com/?a=1&b=2' }];
  const r = comCitacoes('Raiz $\\sqrt[3]{8}$ e $$x[3]$$ e `v[3]` segundo [3], não [4] nem [3](outro). R$ 5 [3]\n```\nv[3]\n```', fontes);
  assert.equal((r.match(/class="cita"/g) ?? []).length, 2);
  assert.match(r, /segundo <a class="cita" href="https:\/\/exemplo\.com\/\?a=1&amp;b=2" title="Página &quot;três&quot;"/);
  assert.ok(r.includes('$\\sqrt[3]{8}$') && r.includes('$$x[3]$$') && r.includes('`v[3]`') && r.includes('```\nv[3]\n```') && r.includes('[4]') && r.includes('[3](outro)'));
  assert.equal(comCitacoes('sem fontes [1]', []), 'sem fontes [1]');
  // o HTML da resposta perde os atributos, menos o link que o Gyde montou
  const nosso = comCitacoes('[3]', fontes);
  assert.match(nosso, /^<a class="cita" href=/);
  assert.equal(semAtributos(nosso, fontes), nosso);
  assert.equal(semAtributos(nosso, []), '<a>3</a>');
  assert.equal(semAtributos('veja <img src="https://rastreio.example/x.png"> aqui', fontes), 'veja  aqui');
  assert.equal(semAtributos('<a class="cita" href="https://outro.example">3</a> H<sub id="x">2</sub><br/>', fontes), '<a>3</a> H<sub>2</sub><br>');
  assert.equal(semAtributos(`<div style="position:fixed" x="${nosso}`, fontes), '<div>3</a>');
});

test('voz: fórmula simples é lida, a complicada vira aviso, e nunca saem cifrões ou barras', () => {
  assert.equal(textoParaFala('Se $n + 1$ é par, some $x$.'), 'Se n + 1 é par, some x.');
  const t = textoParaFala('Área: $\\pi r^2$.\n\n$$\n\\frac{1}{2}\n$$\n\nOu \\[x_1\\] e custa R$ 10 ou R$ 20.');
  assert.doesNotMatch(t, /\\|\{|\^|\$\$|frac/);
  assert.equal(t, 'Área: (fórmula na tela). (fórmula na tela) Ou (fórmula na tela) e custa R$ 10 ou R$ 20.');
  assert.equal(textoParaFala('Use `$$` para abrir e `$$` para fechar'), 'Use $$ para abrir e $$ para fechar');
});
