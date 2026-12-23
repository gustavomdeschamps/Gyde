// O que a pessoa escreveu ou recebeu não se perde: clique duplo, outra conversa aberta no meio, recarregar, IA fora do ar,
// arquivo editado à mão. Cada verificação nasceu de um defeito real, corrigido na 2.11.0.
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { subirServidor, abrirNavegador, clienteApi, placar, criarProjetoForja, espera } from './ajuda.mjs';
import { provedorFalso } from './provedor-falso.mjs';

const { ok, fim } = placar();
const ia = await provedorFalso();
const servidor = await subirServidor({ env: { FREELLMAPI_URL: ia.url, FREELLMAPI_KEY: 'freellmapi-teste-falsa-0000' } });
const api = clienteApi(servidor.base);
const conta = await api.criarConta({ nome: 'Dora' });
const proj = criarProjetoForja();
const nav = await abrirNavegador();
const { avaliar, esperar } = nav;
const transmitindo = `document.querySelector('#sendBtn').classList.contains('streaming')`;
const digitar = (texto) => avaliar(`(()=>{ const t = document.querySelector('#input'); t.focus(); t.value = ${JSON.stringify(texto)}; t.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
const enter = () => avaliar(`document.querySelector('#input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
const abrir = async (hash) => { await nav.ir(`${servidor.base}/?r=${Date.now()}${hash}`, 1500); await esperar(`document.querySelector('#gate')?.hidden && document.querySelector('#userName')?.textContent !== ''`); await espera(500); };
const clicar = async (x, y, clickCount) => { for (const type of ['mousePressed', 'mouseReleased']) await nav.enviar('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount }); };
const conversa = async (pergunta) => {
  const { id } = await (await api.pedir('POST', '/api/conversations', {})).json();
  if (pergunta) await (await api.pedir('POST', `/api/conversations/${id}/messages`, { mode: 'new', content: pergunta, attachments: [], kind: 'chat' })).text();
  return id;
};
const mensagens = async (id) => (await (await api.pedir('GET', `/api/conversations/${id}`)).json()).messages;
const novaSessao = async () => (await (await api.pedir('POST', '/api/codigo/sessoes', { pasta: proj.pasta })).json()).id;
const tarefa = async (id, texto) => (await api.pedir('POST', `/api/codigo/sessoes/${id}/tarefa`, { texto })).text();
try {
  await nav.entrar(servidor.base, conta);

  // ---------- chat ----------
  await abrir('#/');
  await digitar('Uma lista LONGA de linguagens');
  const botao = await avaliar(`(() => { const r = document.querySelector('#sendBtn').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await clicar(botao.x, botao.y, 1); await espera(120); await clicar(botao.x, botao.y, 2);
  await espera(1500);
  ok('clique duplo em Enviar não cancela a resposta', await avaliar(transmitindo));

  const outra = await conversa('oi');
  await abrir('#/');
  await digitar('Outra lista LONGA');
  await enter();
  await esperar(`(document.querySelector('.msg.assistant .md')?.textContent.length || 0) > 60`);
  await avaliar(`(location.hash = '#/c/${outra}', 1)`);
  await esperar(`document.querySelector('.msg.user .bubble')?.textContent === 'oi'`);
  ok('com uma resposta chegando em outra conversa, dá para escrever nesta', !(await avaliar(transmitindo)));

  await abrir('#/');
  await digitar('TITULO-LENTO primeira pergunta');
  await enter();
  await esperar(`/Resposta de teste/.test(document.querySelector('.msg.assistant .md')?.textContent || '')`);
  await espera(1000);
  ok('resposta pronta libera o campo, mesmo com o título ainda sendo criado', !(await avaliar(transmitindo)));

  const apagada = await conversa();
  const emCurso = api.pedir('POST', `/api/conversations/${apagada}/messages`, { mode: 'new', content: 'lista LONGA', attachments: [], kind: 'chat' }).then((r) => r.text());
  await espera(1000);
  await api.pedir('DELETE', `/api/conversations/${apagada}`);
  await emCurso;
  ok('excluir a conversa no meio da resposta não dá erro de banco no servidor', !/FOREIGN KEY constraint failed/.test(servidor.saida.join('')));

  // ---------- Forja ----------
  const caminho = path.join(proj.pasta, 'soma.js');
  const original = readFileSync(caminho);
  const ansi = Buffer.from(`// Função de adição (arquivo salvo em ANSI)\r\n${original.toString('utf8').replace(/\n/g, '\r\n')}`, 'latin1');
  writeFileSync(caminho, ansi);
  await tarefa(await novaSessao(), 'Corrija a função soma em soma.js');
  ok('arquivo ANSI (Windows-1252) fica intacto: a Forja recusa em vez de estragar os acentos', readFileSync(caminho).equals(ansi), JSON.stringify(readFileSync(caminho, 'utf8').slice(0, 45)));

  writeFileSync(caminho, original);
  const sessao = await novaSessao();
  await tarefa(sessao, 'Corrija a função soma em soma.js');
  await tarefa(sessao, 'REVISAR-ERRO crie a nota');
  appendFileSync(path.join(proj.pasta, 'nota-revisao.txt'), 'linha escrita à mão\n');
  const recusado = await api.pedir('POST', `/api/codigo/sessoes/${sessao}/desfazer`);
  ok('Desfazer recusa o arquivo editado à mão', recusado.status === 409, `(${recusado.status})`);
  await api.pedir('POST', `/api/codigo/sessoes/${sessao}/desfazer`);
  ok('repetir o Desfazer recusado (arquivo editado à mão) não desfaz uma tarefa mais antiga', /a \+ b/.test(proj.ler('soma.js')));

  if (process.platform === 'win32') { // a tarefa LONGA roda um comando, e a Forja só roda comandos no Windows
    const longa = await novaSessao();
    await abrir(`#/agente/${longa}`);
    await avaliar(`(()=>{ const t = document.querySelector('#agenteView textarea'); t.value = 'Rode um comando LONGA'; t.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#agenteView form').requestSubmit(); return 1; })()`);
    await esperar(`document.querySelector('.ag-passo.rodando') !== null`);
    // recarregar de verdade (F5): trocando o endereço, o Chrome pode guardar a página antiga viva, com a tarefa ainda rodando
    await nav.enviar('Page.reload', {}); await espera(1500);
    for (let i = 0; i < 20 && (await (await api.pedir('GET', `/api/codigo/sessoes/${longa}`)).json()).trabalhando; i++) await espera(500);
    ok('recarregar no meio: quando a tarefa acaba, o aviso "ainda está trabalhando" some', await esperar(`document.querySelector('.forja-proj-txt b') !== null && !/ainda está trabalhando/.test(document.querySelector('#agenteView').textContent)`, 15_000), await avaliar(`document.querySelector('#agenteView').textContent.replace(/\\s+/g, ' ').slice(0, 600)`));
  }

  // ---------- pergunta feita enquanto o Gyde ainda está abrindo (computador lento) ----------
  for (const [caso, lista, criacao, envio] of [['a conversa fica pronta antes', 1500, 0, 2500], ['a conversa ainda está sendo criada', 600, 2000, 0]]) {
    const { result } = await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: `{ const f = window.fetch, lento = (ms) => new Promise((r) => setTimeout(r, ms));
      window.fetch = async (u, x) => { const m = x?.method ?? 'GET'; if (/\\/messages$/.test(u)) await lento(${envio}); else if (u === '/api/conversations') await lento(m === 'POST' ? ${criacao} : ${lista}); return f(u, x); }; }` });
    await nav.ir(`${servidor.base}/?r=${Date.now()}#/`, 0);
    await esperar(`document.querySelector('#gate')?.hidden && document.querySelector('#userName')?.textContent !== '' && document.querySelector('#input') !== null`);
    await digitar('pergunta feita cedo'); await enter();
    await avaliar(`(() => { window.__sumiu = 0; let viu = false; const olhar = () => { const ha = document.querySelector('.msg.user') !== null; if (ha) viu = true; else if (viu) window.__sumiu++; requestAnimationFrame(olhar); }; olhar(); return 1; })()`);
    const respondeu = await esperar(`document.querySelectorAll('.msg.assistant .md').length === 1 && !${transmitindo}`);
    ok(`pergunta feita com o Gyde ainda abrindo é respondida (${caso})`, respondeu, await avaliar(`JSON.stringify({ campo: document.querySelector('#input').value, mensagens: document.querySelectorAll('.msg').length, hash: location.hash })`));
    ok(`e a pergunta não some da tela no meio (${caso})`, respondeu && await avaliar('window.__sumiu === 0'), String(await avaliar('window.__sumiu')));
    await nav.enviar('Page.removeScriptToEvaluateOnNewDocument', { identifier: result.identifier });
  }

  // ---------- pedido à Forja feito enquanto a sessão ainda está abrindo ----------
  {
    const s = await novaSessao(); await tarefa(s, 'primeiro pedido');
    const { result } = await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: `{ const f = window.fetch; window.fetch = async (u, x) => { if (u === '/api/codigo/sessoes/${s}' && !x?.method) await new Promise((r) => setTimeout(r, 2500)); return f(u, x); }; }` });
    await nav.ir(`${servidor.base}/?r=${Date.now()}#/agente/${s}`, 0);
    await esperar(`document.querySelector('#gate')?.hidden && document.querySelector('#agenteView textarea') !== null`);
    const cedo = await avaliar(`(() => { const antes = document.querySelector('#abaCidade') === null; const t = document.querySelector('#agenteView textarea'); t.value = 'CIDADE-AO-VIVO: segundo pedido'; t.dispatchEvent(new Event('input', { bubbles: true })); for (let i = 0; i < 2; i++) document.querySelector('#agenteView form').requestSubmit(); return antes; })()`);
    const certo = await esperar(`document.querySelector('#abaCidade') !== null && document.querySelectorAll('.forja-turno').length === 2 && /primeiro pedido[\\s\\S]*segundo pedido/.test(document.querySelector('#agenteView').textContent)`, 30_000);
    ok('pedido feito com a Forja ainda abrindo é enviado uma vez, e as abas e o histórico aparecem', cedo && certo, await avaliar(`JSON.stringify({ cedo: ${cedo}, abas: document.querySelector('#abaCidade') !== null, turnos: document.querySelectorAll('.forja-turno').length, campo: document.querySelector('#agenteView textarea').value })`));
    await nav.enviar('Page.removeScriptToEvaluateOnNewDocument', { identifier: result.identifier });
  }

  // ---------- IA fora do ar (por último: o provedor falso fecha aqui) ----------
  const boa = await conversa('pergunta com resposta boa');
  await abrir(`#/c/${boa}`);
  await ia.fechar();
  await avaliar(`document.querySelector('.msg.assistant [title="Gerar de novo"]').click()`);
  await esperar(`document.querySelector('.msg-error') !== null`, 20_000);
  ok('"Gerar de novo" com a IA fora do ar não perde a resposta antiga', (await mensagens(boa)).some((m) => m.role === 'assistant'));
  await abrir(`#/c/${boa}`);
  ok('pergunta que ficou sem resposta oferece "Tentar de novo" depois de recarregar', await avaliar(`document.querySelectorAll('.msg.assistant').length > 0 || [...document.querySelectorAll('#thread button')].some((b) => /Tentar de novo/.test(b.textContent))`));
  ok('sem erro de JavaScript', nav.erros.length === 0, nav.erros.slice(0, 3).join(' | '));
} finally { await nav.fechar(); await servidor.parar(); await ia.fechar(); await espera(800); try { proj.apagar(); } catch { /* o comando da Forja ainda segura a pasta */ } }
process.exit(fim());
