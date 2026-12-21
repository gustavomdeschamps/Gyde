// O que quem programa usa o dia todo: blocos de código (chat e Forja), diferenças, rolagem, Esc e o topo da Forja.
// A parte da Forja roda comandos pelo cmd.exe: este teste só roda no Windows.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { subirServidor, abrirNavegador, clienteApi, placar, criarProjetoForja } from './ajuda.mjs';
import { provedorFalso } from './provedor-falso.mjs';

if (process.platform !== 'win32') { console.log('PULADO  a Forja roda comandos pelo cmd.exe (só Windows)'); process.exit(0); }
const { ok, fim } = placar();
const ia = await provedorFalso();
const servidor = await subirServidor({ env: { FREELLMAPI_URL: ia.url, FREELLMAPI_KEY: 'freellmapi-teste-falsa-0000' } });
const semIA = await subirServidor({ env: { FREELLMAPI_KEY: '' } });
const api = clienteApi(servidor.base);
const conta = await api.criarConta({ nome: 'Dora' });
const contaSemIA = await clienteApi(semIA.base).criarConta({ nome: 'Leo' });
const proj = criarProjetoForja();
mkdirSync(path.join(proj.pasta, 'uma'));
writeFileSync(path.join(proj.pasta, 'uma/so.js'), 'const um = 1;');
const novaSessao = async () => (await (await api.pedir('POST', '/api/codigo/sessoes', { pasta: proj.pasta })).json()).id;
const conversa = (await (await api.pedir('POST', '/api/conversations', {})).json()).id;
await (await api.pedir('POST', `/api/conversations/${conversa}/messages`, { mode: 'new', content: 'CODIGO-QUEBRADO', attachments: [], model: 'gyde-1', kind: 'chat' })).text();
const nav = await abrirNavegador({ largura: 1280, altura: 800 });
const { avaliar, esperar } = nav;
const digitar = (texto) => avaliar(`(()=>{ const t = document.querySelector('#agenteView textarea'); t.value = ${JSON.stringify(texto)}; t.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
const pedir = async (texto) => { await digitar(texto); await avaliar(`(()=>{ document.querySelector('#agenteView form').requestSubmit(); return 1; })()`); };
const guardarCopias = () => avaliar(`(()=>{ window.__copiado = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copiado = t; } } }); return 1; })()`);
const ENVIAR = `document.querySelector('#agenteView .send')`;
const ROLAGEM = `document.querySelector('#painelForja')`;
const larguraDoNome = `document.querySelector('.forja-proj-txt b').getBoundingClientRect().width`;
try {
  await nav.entrar(servidor.base, conta);

  // ---------- blocos de código no chat ----------
  await nav.ir(`${servidor.base}/?r=1#/c/${conversa}`, 2000);
  await esperar(`document.querySelector('.code-block') !== null`);
  await guardarCopias();
  await avaliar(`document.querySelector('.msg .copy-code').click()`);
  ok('chat: Copiar leva o código do bloco', await esperar(`/console\\.log/.test(window.__copiado)`, 2000));
  ok('código sem ligaduras: "=>" e "->" aparecem como são digitados', await avaliar(`(()=>{ const c = getComputedStyle(document.querySelector('.code-block code')); return c.fontVariantLigatures === 'none' && /^"?Cascadia Mono/.test(c.fontFamily); })()`));
  await avaliar(`(()=>{ document.querySelectorAll('.code-block').forEach((b, i) => { if (i) b.remove(); }); document.querySelector('.code-block code').textContent = 'const linha = "' + 'comprida '.repeat(60) + '";'; return 1; })()`);
  const sobra = `(()=>{ return Math.max(...[...document.querySelectorAll('.code-block pre, .code-block pre code')].map((p) => p.scrollWidth - p.clientWidth)); })()`;
  const antes = await avaliar(sobra);
  await avaliar(`document.querySelector('.wrap-code').click()`);
  ok('"Quebrar linhas longas" mostra a linha inteira sem rolar para o lado', antes > 100 && await avaliar(sobra) <= 0 && await avaliar(`document.querySelector('.wrap-code').getAttribute('aria-pressed') === 'true'`), `sobrava ${antes}px`);

  // ---------- Forja: enviar, rolagem, diferenças ----------
  const s1 = await novaSessao();
  await nav.ir(`${servidor.base}/?r=2#/agente/${s1}`, 2000);
  await esperar(`${ENVIAR} !== null`);
  ok('Forja: Enviar desligado com o campo vazio', await avaliar(`${ENVIAR}.disabled`));
  await digitar('oi');
  ok('Forja: Enviar liga ao escrever', await esperar(`!${ENVIAR}.disabled`, 2000));
  await pedir('DIFF-LINHAS corrija a soma');
  ok('com espaço sobrando, a Forja acompanha o fim', await esperar(`${ROLAGEM}.scrollHeight - ${ROLAGEM}.clientHeight > 250 && ${ROLAGEM}.scrollHeight - ${ROLAGEM}.scrollTop - ${ROLAGEM}.clientHeight < 160`, 30_000));
  const passos = await avaliar(`(()=>{ ${ROLAGEM}.scrollTop = 0; return document.querySelectorAll('.ag-passo').length; })()`);
  await esperar(`document.querySelectorAll('.ag-passo').length > ${passos}`, 15_000);
  ok('quem subiu para ler não é puxado de volta quando chega novidade', await avaliar(`${ROLAGEM}.scrollTop`) === 0);
  ok('aparece "Ir para o fim"', await esperar(`document.querySelector('#agenteView .ir-fim') !== null`, 3000));
  await esperar(`document.querySelector('.forja-resumo') !== null`, 60_000);
  ok('passo terminado fica no passado ("Editou")', await avaliar(`document.querySelector('.ag-passo.ok[data-nome="editar"] b')?.textContent === 'Editou'`));

  ok('resumo conta as linhas que entraram e saíram de verdade', await avaliar(`(()=>{ const c = document.querySelector('.forja-ver .forja-conta'); return c?.querySelector('.mais').textContent === '+2' && c.querySelector('.menos').textContent === '−1'; })()`), await avaliar(`document.querySelector('.forja-ver')?.textContent`));
  await avaliar(`document.querySelector('.forja-ver').click()`);
  ok('clicar no arquivo do resumo abre a diferença', await esperar(`document.querySelector('.forja-vendo .ag-diff') !== null && document.querySelector('.forja-ver').getAttribute('aria-expanded') === 'true'`, 2000));
  ok('linha que não mudou aparece uma vez, sem cor', await avaliar(`(()=>{ const l = [...document.querySelectorAll('.forja-vendo .ag-diff span')].filter((s) => /function soma/.test(s.textContent)); return l.length === 1 && l[0].className === 'igual'; })()`));
  await avaliar(`document.querySelector('.forja-ver').click()`);
  ok('clicar de novo fecha', await esperar(`document.querySelector('.forja-vendo') === null`, 2000));

  await guardarCopias();
  await avaliar(`document.querySelector('.forja-resposta .copy-code').click()`);
  ok('Forja: Copiar leva o código da resposta', await esperar(`/const dobro/.test(window.__copiado)`, 2000));
  await avaliar(`document.querySelector('.forja-resposta .run-code').click()`);
  ok('Forja: Executar mostra a saída embaixo do bloco', await esperar(`document.querySelector('.forja-resposta .run-output') !== null && !document.querySelector('.forja-resposta .run-output .loading-line')`, 15_000));

  // ---------- Esc ----------
  await pedir('Rode o comando LONGA');
  await esperar(`document.querySelector('.ag-passo.rodando[data-nome="executar"]') !== null`, 30_000);
  await avaliar(`document.querySelector('#agenteView textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`);
  ok('Esc para a tarefa da Forja', await esperar(`/Parado/.test([...document.querySelectorAll('.forja-status')].pop()?.textContent || '')`, 15_000));

  // ---------- topo e campo com pouco espaço ----------
  await avaliar(`[...document.querySelectorAll('.forja-acoes .btn')].find((b) => /Ao vivo/.test(b.textContent)).click()`);
  await esperar(`document.querySelector('.ao-vivo') !== null`, 5000);
  ok('1280 com o Ao vivo aberto: dá para ler o nome do projeto', await avaliar(larguraDoNome) >= 90, `${Math.round(await avaliar(larguraDoNome))}px`);
  ok('1280 com o Ao vivo aberto: a dica do campo cabe numa linha', await avaliar(`(()=>{ const t = document.querySelector('#agenteView textarea'); return t.scrollHeight <= t.clientHeight; })()`));
  await avaliar(`document.querySelector('.ao-vivo button[aria-label="Fechar o Ao vivo e parar o projeto"]').click()`);

  await avaliar(`(()=>{ localStorage.setItem('cidadeModo', 'lista'); document.querySelector('#abaCidade').click(); return 1; })()`);
  await esperar(`/so\\.js/.test(document.querySelector('#painelForja')?.textContent || '')`, 10_000);
  const cidade = await avaliar(`document.querySelector('#painelForja').innerText`);
  ok('Cidade: "1 arquivo · 1 linha" no singular', /1 arquivo · 1 linha\b/.test(cidade) && !/\b1 (arquivos|linhas|mudanças|commits)\b/.test(cidade));

  await nav.ir(`${servidor.base}/?r=3#/skills`, 1500);
  ok('Skills: sem barra vazia nem "Comparar respostas" em cima do título', await avaliar(`document.querySelector('.topbar').offsetHeight === 0 && document.querySelector('.comparar-abrir').offsetHeight === 0`));

  await avaliar(`document.querySelector('#openSettings').click()`);
  await esperar(`document.querySelector('.config-linha .btn') !== null`, 5000);
  ok('Configurações: botões numa linha só', await avaliar(`[...document.querySelectorAll('.config-linha > .btn')].every((b) => b.getBoundingClientRect().height < 48)`));

  const cel = await abrirNavegador({ largura: 375, altura: 812, movel: true });
  try {
    await cel.entrar(servidor.base, conta);
    await cel.ir(`${servidor.base}/?r=4#/agente/${s1}`, 2500);
    await cel.esperar(`[...document.querySelectorAll('.forja-acoes .btn')].some((b) => /Desfazer/.test(b.textContent))`);
    ok('375 com Desfazer no topo: o nome do projeto continua visível', await cel.avaliar(larguraDoNome) >= 60, `${Math.round(await cel.avaliar(larguraDoNome))}px`);
    ok('375: nada passa da largura da tela', await cel.avaliar(`document.documentElement.scrollWidth <= 375 && [...document.querySelectorAll('.ag-passo')].every((p) => p.getBoundingClientRect().right <= 375)`));
    ok('375: botões do código sem quebrar a palavra', await cel.avaliar(`[...document.querySelectorAll('.code-head button')].every((b) => b.getBoundingClientRect().height < 34)`));
    ok('tela de toque: o menu de cada conversa fica à vista', await cel.avaliar(`[...document.querySelectorAll('.conv-menu-btn')].length > 0 && [...document.querySelectorAll('.conv-menu-btn')].every((b) => getComputedStyle(b).opacity === '1')`));
    await cel.avaliar(`document.querySelector('#openSettings').click()`);
    await cel.esperar(`document.querySelector('dialog[open] [data-aba="dados"]') !== null`);
    await cel.avaliar(`document.querySelector('[data-aba="dados"]').click()`);
    ok('375: a aba escolhida nas Configurações aparece inteira', await cel.esperar(`(()=>{ const a = document.querySelector('[data-aba="dados"]').getBoundingClientRect(), f = document.querySelector('.config-abas').getBoundingClientRect(); return a.left >= f.left - 1 && a.right <= f.right + 1; })()`, 2000));
    await cel.entrar(semIA.base, contaSemIA);
    await cel.ir(`${semIA.base}/?r=5`, 2500);
    ok('sem IA conectada, o rodapé não diz "Online"', await cel.esperar(`document.querySelector('#usoChip')?.textContent.trim() === 'IA não conectada' && document.querySelector('#usoChip').dataset.estado === 'erro'`, 5000), await cel.avaliar(`document.querySelector('#usoChip')?.textContent`));
  } finally { await cel.fechar(); }
  ok('sem erro de JavaScript', nav.erros.length === 0, nav.erros.slice(0, 3).join(' | '));
} finally { await nav.fechar(); await servidor.parar(); await semIA.parar(); await ia.fechar(); proj.apagar(); }
process.exit(fim());
