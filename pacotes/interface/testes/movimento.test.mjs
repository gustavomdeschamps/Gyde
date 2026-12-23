// Contas do movimento da interface que dão para conferir sem navegador (o resto está em testes-e2e/movimento.e2e.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { textoParcial } from '../src/chat/texto-vivo.ts';
import { TEMPOS, SUAVE } from '../src/movimento.ts';
import { PENSANDO } from '../src/icones.ts';

const ler = (caminho) => readFileSync(new URL(caminho, import.meta.url), 'utf8');

test('texto pela metade não mostra marca de Markdown solta', () => {
  const casos = [
    // só marcas na última linha: esperam a linha ter texto ("-" sozinho viraria título da linha de cima)
    ['Frutas:\n-', 'Frutas:\n'], ['Frutas:\n- ', 'Frutas:\n'], ['Passos\n1.', 'Passos\n'], ['Oi\n\n##', 'Oi\n\n'], ['Oi\n\n- **', 'Oi\n\n'],
    ['Oi\n\n---', 'Oi\n\n'], ['Oi\n\n```js', 'Oi\n\n'], ['Oi\n\n``', 'Oi\n\n'],
    // negrito, código e link abertos aparecem já formatados
    ['Isto é **muito impor', 'Isto é **muito impor**'], ['Isto é **muito ', 'Isto é **muito**'], ['Isto é **', 'Isto é '], ['Isto é *', 'Isto é '],
    ['Use `npm ins', 'Use `npm ins`'], ['Use `', 'Use '], ['- **Use `npm', '- **Use `npm`**'], ['Veja [o site](https://exem', 'Veja o site'],
    // tabela só aparece com a linha de traços completa
    ['Veja:\n\n| A | B |\n|--', 'Veja:\n\n'], ['Veja:\n| A |', 'Veja:\n'], ['| A |\n|---|\n| 1', '| A |\n|---|\n| 1'],
    // dentro de um bloco de código, só a cerca pela metade espera
    ['```js\nconst a = `x${b}', '```js\nconst a = `x${b}'], ['```js\na ** b', '```js\na ** b'], ['```js\na()\n``', '```js\na()\n'],
    // texto completo passa igual
    ['Resposta: 42', 'Resposta: 42'], ['42', '42'], ['Use `a ** b` e **pronto**.', 'Use `a ** b` e **pronto**.'], ['', ''],
  ];
  for (const [entra, sai] of casos) assert.equal(textoParcial(entra), sai, JSON.stringify(entra));
});

test('fórmula pela metade espera fechar; preço, variável e código não somem', () => {
  const casos = [
    ['A conta é\n\n$$\n\\frac{1}{2', 'A conta é'], ['A conta é $$x', 'A conta é'], ['Veja \\[ a + b', 'Veja'], ['Veja \\( a^2', 'Veja'],
    ['A raiz $\\sqrt{2', 'A raiz'], ['Onde $x^2$ e $y^', 'Onde $x^2$ e'], ['$$x^2$$ é a área', '$$x^2$$ é a área'], ['Vale $x^2$ sempre', 'Vale $x^2$ sempre'],
    ['$$\n|x|\n$$', '$$\n|x|\n$$'], ['Custa R$ 10 e US$ 5 hoje', 'Custa R$ 10 e US$ 5 hoje'], ['Custa $5 no site', 'Custa $5 no site'], ['Use $HOME aqui', 'Use $HOME aqui'],
    ['Rode `echo $$` e veja', 'Rode `echo $$` e veja'], ['```sh\necho $$ \\[ x', '```sh\necho $$ \\[ x'],
  ];
  for (const [entra, sai] of casos) assert.equal(textoParcial(entra), sai, JSON.stringify(entra));
});

test('os tempos do JavaScript são os mesmos do style.css', () => {
  const css = ler('../src/style.css');
  for (const [nome, ms] of Object.entries(TEMPOS)) assert.match(css, new RegExp(`--${nome}: ${ms}ms;`));
  assert.ok(css.includes(`--ease: ${SUAVE};`));
});

test('a trilha e a estrela do "pensando" são as do logo', () => {
  const logo = ler('../public/logo.svg');
  const trilha = logo.match(/d="(M15 50C[^"]+)"/)[1], estrela = logo.match(/d="(M46 6Q[^"]+)"/)[1];
  assert.ok(PENSANDO.includes(trilha), 'a trilha do logo mudou: ajuste PENSANDO em icones.ts');
  assert.ok(ler('../src/style.css').includes(estrela), 'a estrela do logo mudou: ajuste --estrela em style.css');
});
