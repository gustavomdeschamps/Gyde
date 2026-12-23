// Casos em que uma versão do trabalho podia se perder: Desfazer com o arquivo mudando no meio da tarefa, e duas respostas
// ao mesmo tempo na mesma conversa. Servidor de verdade, com um provedor de IA falso que segue um roteiro.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { subirServidorDeTeste } from './subir-servidor.mjs';
import { apagarSeguro } from '../../../ferramentas/limpeza-segura.mjs';

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const pastas = [];
const pastaNova = () => { const p = mkdtempSync(path.join(tmpdir(), 'gyde-desfazer-')); pastas.push(p); return p; };
let ia, servidor, cookie, responder, dados;

const json = (res, texto) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content: texto } }] })); };
const pedaco = (res, texto) => res.write(`data: ${JSON.stringify({ model: 'falso', choices: [{ delta: { content: texto } }] })}\n\n`);
const fim = (res, motivo = 'stop') => res.end(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: motivo }] })}\n\ndata: [DONE]\n\n`);
const responde = (texto, demora = 0, motivo) => (_c, res) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); pedaco(res, texto); setTimeout(() => fim(res, motivo), demora); };
const pedir = (metodo, rota, corpo) => fetch(servidor.base + rota, { method: metodo, headers: { 'Content-Type': 'application/json', 'x-gyde': '1', Cookie: cookie ?? '' }, ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }) });

before(async () => {
  ia = http.createServer(async (req, res) => {
    if (req.url === '/health') return res.end('{"ok":true}');
    res.setHeader('Content-Type', 'application/json');
    if (req.url.startsWith('/v1/models')) return res.end(JSON.stringify({ data: [{ id: 'qwen3.8-27b' }, { id: 'codestral' }] }));
    if (req.method !== 'POST') return res.end('{}');
    let texto = ''; for await (const d of req) texto += d;
    const c = JSON.parse(texto);
    if (c.stream || /Você é a Forja/.test(JSON.stringify(c.messages[0].content))) return responder(c, res);
    json(res, 'Título');
  });
  await new Promise((r) => ia.listen(0, '127.0.0.1', r));
  dados = pastaNova();
  servidor = await subirServidorDeTeste({ DATA_DIR: dados, GYDE_ENV_FILE: path.join(dados, '.env'), GYDE_MODE: '', FREELLMAPI_URL: `http://127.0.0.1:${ia.address().port}`, FREELLMAPI_KEY: 'chave-falsa', OLLAMA_URL: 'http://127.0.0.1:1', GYDE_IA_SO: '' });
  cookie = (await pedir('POST', '/api/auth/register', { name: 'Ana', email: 'ana@t.test', password: 'senha12345' })).headers.get('set-cookie').split(';')[0];
});
after(async () => {
  const saiu = new Promise((r) => servidor.proc.once('exit', r));
  servidor.proc.kill(); await saiu;
  ia.closeAllConnections(); ia.close();
  for (const p of pastas) apagarSeguro(p);
});

async function conversa() {
  const { id } = await (await pedir('POST', '/api/conversations', {})).json();
  const mandar = (corpo) => pedir('POST', `/api/conversations/${id}/messages`, corpo);
  const mensagens = async () => (await (await pedir('GET', `/api/conversations/${id}`)).json()).messages;
  responder = responde('Resposta original.');
  await (await mandar({ content: 'P1', mode: 'new' })).text();
  return { id, mandar, mensagens };
}

test('com o índice da busca estragado, a pergunta e a resposta são gravadas do mesmo jeito', async () => {
  const c = await conversa();
  await pedir('GET', '/api/conversations?q=original'); // põe as mensagens no índice
  const db = new DatabaseSync(path.join(dados, 'chat.db'), { defensive: false });
  try { db.exec("PRAGMA busy_timeout = 5000; UPDATE busca_mensagens_data SET block = x'ffff'"); } finally { db.close(); }
  responder = responde('Resposta depois do estrago.');
  assert.match(await (await c.mandar({ content: 'P2', mode: 'new' })).text(), /"type":"done"/);
  assert.deepEqual((await c.mensagens()).map((m) => m.content), ['P1', 'Resposta original.', 'P2', 'Resposta depois do estrago.']);
  const { conversations } = await (await pedir('GET', '/api/conversations?q=estrago')).json();
  assert.deepEqual(conversations.map((x) => x.id), [c.id]);
  const { itens } = await (await pedir('GET', '/api/diagnostico/verificar')).json();
  assert.equal(itens.find((i) => i.id === 'banco').estado, 'ok');
});

test('com uma resposta sendo escrita, a segunda na mesma conversa é recusada e nada se perde', async () => {
  const c = await conversa();
  const [pergunta, resposta] = await c.mensagens();
  responder = responde('Resposta nova.', 1200);
  const primeira = c.mandar({ mode: 'regenerate', messageId: resposta.id }).then((r) => r.text());
  await espera(400);
  for (const corpo of [{ content: 'Outra aba', mode: 'new' }, { mode: 'regenerate', messageId: resposta.id }, { mode: 'edit', messageId: pergunta.id, content: 'Editada' }]) assert.equal((await c.mandar(corpo)).status, 409, corpo.mode);
  await primeira;
  assert.deepEqual((await c.mensagens()).map((m) => m.content), ['P1', 'Resposta nova.']);
});

test('resposta cortada com um bloco de código aberto fecha o bloco certo antes do aviso', async () => {
  for (const [texto, comeco] of [['````md\n```js\nlet a = 1;\n```\ntexto', '\n````\n\n*('], ['~~~js\nlet a = 1', '\n~~~\n\n*('], ['```npm i```\nO texto segue.', 'segue.\n\n*(']]) {
    const c = await conversa();
    responder = responde(texto, 0, 'length');
    await (await c.mandar({ content: 'q', mode: 'new' })).text();
    const salva = (await c.mensagens()).at(-1).content;
    assert.ok(salva.includes(comeco), salva);
  }
});

const acao = (ferramenta, args) => ({ pensamento: 'x', acoes: [{ ferramenta, args }] });
const troca = (caminho, procurar, substituir) => acao('editar', { caminho, procurar, substituir });
async function tarefa(pasta, roteiro, aoPasso = () => {}) {
  const { id } = await (await pedir('POST', '/api/codigo/sessoes', { pasta })).json();
  let i = 0;
  const passos = [...roteiro, { pensamento: 'x', resposta: 'Terminei a troca pedida.' }];
  responder = (_c, res) => { aoPasso(i); json(res, JSON.stringify(passos[Math.min(i++, passos.length - 1)])); };
  await (await pedir('POST', `/api/codigo/sessoes/${id}/tarefa`, { texto: 'troque o texto' })).text();
  return { desfazer: async () => (await pedir('POST', `/api/codigo/sessoes/${id}/desfazer`, {})).json() };
}
const soWindows = { skip: process.platform === 'win32' ? false : 'a Forja só roda comandos no Windows' };

test('App.txt e app.txt são o mesmo arquivo: o Desfazer volta ao começo', soWindows, async () => {
  const p = pastaNova(), arq = path.join(p, 'App.txt');
  writeFileSync(arq, 'um\n');
  const t = await tarefa(p, [troca('App.txt', 'um', 'dois'), troca('app.txt', 'dois', 'três')]);
  assert.equal(readFileSync(arq, 'utf8'), 'três\n');
  await t.desfazer();
  assert.equal(readFileSync(arq, 'utf8'), 'um\n');
});

test('um comando mudou o arquivo no meio da tarefa: o original continua alcançável', soWindows, async () => {
  const p = pastaNova(), arq = path.join(p, 'a.txt');
  writeFileSync(arq, 'um\n');
  writeFileSync(path.join(p, 'build.js'), "const fs = require('fs'); fs.writeFileSync('a.txt', fs.readFileSync('a.txt', 'utf8').trim() + ';\\n');");
  const t = await tarefa(p, [troca('a.txt', 'um', 'dois'), acao('executar', { comando: 'node build.js' }), troca('a.txt', 'dois', 'três')]);
  assert.equal(readFileSync(arq, 'utf8'), 'três;\n');
  const primeiro = await t.desfazer();
  assert.equal(readFileSync(arq, 'utf8'), 'dois;\n');
  assert.match(primeiro.saida, /Desfazer de novo/);
  assert.equal(primeiro.podeDesfazer, true);
  await t.desfazer();
  assert.equal(readFileSync(arq, 'utf8'), 'um\n');
});

test('a pessoa salvou o arquivo enquanto um comando rodava: o Desfazer não apaga o trabalho dela', soWindows, async () => {
  const p = pastaNova(), arq = path.join(p, 'a.txt');
  writeFileSync(arq, 'um\n');
  writeFileSync(path.join(p, 'fix.js'), 'setTimeout(() => {}, 1500);');
  const t = await tarefa(p, [troca('a.txt', 'um', 'dois'), acao('executar', { comando: 'node fix.js' })], (i) => { if (i === 1) setTimeout(() => writeFileSync(arq, 'dois\nTRABALHO DA PESSOA\n'), 800); });
  const r = await t.desfazer();
  assert.match(r.error, /alterado depois da Forja/);
  assert.match(readFileSync(arq, 'utf8'), /TRABALHO DA PESSOA/);
});

test('"Apagar todas as conversas da Forja" apaga também as que não cabem na lista da tela (50)', async () => {
  const pasta = pastaNova();
  for (let i = 0; i < 53; i++) assert.equal((await pedir('POST', '/api/codigo/sessoes', { pasta })).status, 201);
  const antes = (await (await pedir('GET', '/api/codigo/sessoes')).json()).sessoes.length;
  assert.equal(antes, 50);
  const { apagadas } = await (await pedir('DELETE', '/api/codigo/sessoes')).json();
  assert.ok(apagadas >= 53, `apagou ${apagadas}`);
  assert.deepEqual((await (await pedir('GET', '/api/codigo/sessoes')).json()).sessoes, []);
});
