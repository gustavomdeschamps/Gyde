// Botão Executar num código Python sem internet: o Gyde explica e deixa tentar de novo (antes, carregava para sempre).
import { subirServidor, abrirNavegador, clienteApi, placar } from './ajuda.mjs';
import { provedorFalso } from './provedor-falso.mjs';

const { ok, fim } = placar();
const ia = await provedorFalso();
const servidor = await subirServidor({ env: { FREELLMAPI_URL: ia.url, FREELLMAPI_KEY: 'freellmapi-teste-falsa-0000' } });
const conta = await clienteApi(servidor.base).criarConta({ nome: 'Clara Teste' });
const nav = await abrirNavegador();
const { avaliar, esperar } = nav;
const BOTAO = `document.querySelector('.msg.assistant .run-code[data-lang="python"]')`;
try {
  await nav.entrar(servidor.base, conta);
  await nav.ir(`${servidor.base}/?r=1#/`, 2500);
  await avaliar(`(()=>{ const t = document.querySelector('#input'); t.value = ${JSON.stringify('veja\n```python\nprint(1)\n```')}; t.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#composer').requestSubmit(); return 1; })()`);
  ok('a resposta traz o botão Executar', await esperar(`!document.querySelector('#sendBtn').classList.contains('streaming') && ${BOTAO}`));
  // o programa que baixa o Python aponta para um endereço que não responde
  await avaliar(`(()=>{ const W = window.Worker; window.Worker = function () { return new W(URL.createObjectURL(new Blob(['importScripts("http://127.0.0.1:1/pyodide.js")'], { type: 'text/javascript' }))); }; ${BOTAO}.click(); return 1; })()`);
  ok('sem internet: explica e libera o botão', await esperar(`/precisa de internet na primeira vez/.test(document.querySelector('.run-output')?.textContent || '') && !${BOTAO}.disabled`, 10_000), await avaliar(`document.querySelector('.run-output')?.textContent`));
  // a janela do Passo a passo abre mesmo assim, e some de vez ao fechar
  await avaliar(`document.querySelector('.msg.assistant .trace-code').click()`);
  ok('Passo a passo abre', await esperar(`document.querySelectorAll('dialog[open]').length === 1`));
  await avaliar(`document.querySelector('dialog[open] [aria-label="Fechar"]').click()`);
  ok('Passo a passo fecha e sai da página', await esperar(`document.querySelector('dialog[open]') === null && document.querySelector('.trace-dialog') === null`, 10_000));
} finally {
  await nav.fechar(); await servidor.parar(); await ia.fechar();
}
process.exit(fim());
