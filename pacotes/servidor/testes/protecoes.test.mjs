// Defeitos achados na revisão da 2.11, cada um reproduzido contra um servidor de verdade (pasta temporária, IA falsa):
// site de fora falando com o Gyde, cookie estragado, conversa perdida quando a IA falha, resposta cortada sem aviso,
// Desfazer que apagava o trabalho da pessoa, acentos estragados e comando que ficava preso.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { subirServidorDeTeste } from './subir-servidor.mjs';

const textoDe = (c) => (typeof c === 'string' ? c : c.map((p) => p.text ?? '').join(' '));
let ia, servidor, pasta, cookie;
let responder = null; // (corpo, res) => void: o que a IA falsa faz no próximo pedido
const stream = (res, partes, fim = 'stop') => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  for (const p of partes) res.write(`data: ${JSON.stringify({ model: 'falso', choices: [{ delta: { content: p } }] })}\n\n`);
  res.end(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: fim }] })}\n\ndata: [DONE]\n\n`);
};
const json = (res, conteudo, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(status === 200 ? { choices: [{ message: { content: conteudo } }] } : { error: { message: conteudo } })); };
const pedir = (metodo, rota, corpo, extra = {}) => fetch(servidor.base + rota, { method: metodo, headers: { 'Content-Type': 'application/json', 'x-gyde': '1', Cookie: cookie ?? '', ...extra }, ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }) });
const eventos = async (r) => (await r.text()).split('\n').filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5)));
const temporarias = [];
const novaPasta = (nome) => { const p = mkdtempSync(path.join(tmpdir(), `gyde-${nome}-`)); temporarias.push(p); return p; };

before(async () => {
  ia = http.createServer(async (req, res) => {
    if (req.url === '/health') { res.end('{"ok":true}'); return; }
    if (req.url.startsWith('/v1/models')) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ data: [{ id: 'qwen3.8-27b' }, { id: 'codestral' }] })); return; }
    if (req.method !== 'POST') { res.setHeader('Content-Type', 'application/json'); res.end('{}'); return; }
    let t = ''; for await (const d of req) t += d;
    const corpo = JSON.parse(t);
    if (/Você é a Forja/.test(textoDe(corpo.messages[0].content)) || corpo.stream) return responder(corpo, res);
    return json(res, 'Título');
  });
  await new Promise((ok) => ia.listen(0, '127.0.0.1', ok));
  pasta = novaPasta('protecoes');
  servidor = await subirServidorDeTeste({ DATA_DIR: pasta, GYDE_ENV_FILE: path.join(pasta, '.env'), GYDE_MODE: '', FREELLMAPI_URL: `http://127.0.0.1:${ia.address().port}`, FREELLMAPI_KEY: 'chave-falsa', OLLAMA_URL: 'http://127.0.0.1:1', GYDE_IA_SO: '' });
  const r = await pedir('POST', '/api/auth/register', { name: 'Ana', email: 'ana@t.test', password: 'senha12345' });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(async () => {
  ia.closeAllConnections(); ia.close();
  servidor.proc.kill(); if (servidor.proc.exitCode === null) await new Promise((r) => servidor.proc.once('exit', r));
  for (const p of temporarias) rmSync(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
});

test('modo pessoal recusa pedido feito por outro endereço (DNS rebinding); localhost continua valendo', async () => {
  const com = (host) => new Promise((ok, falha) => http.get({ host: '127.0.0.1', port: new URL(servidor.base).port, path: '/api/status', headers: { Host: host } }, (r) => { r.resume(); ok(r.statusCode); }).on('error', falha));
  assert.equal(await com('site-de-fora.com'), 403);
  assert.equal(await com('localhost:3210'), 200);
});

test('cookie estragado de outro programa não derruba a API', async () => {
  assert.equal((await pedir('GET', '/api/conversations', undefined, { Cookie: `outro=%E0%A4%A; ${cookie}` })).status, 200);
});

test('gerar de novo e editar: se a IA falhar, a conversa continua como estava; se der certo, troca', async () => {
  const conv = await (await pedir('POST', '/api/conversations', {})).json();
  const mensagens = async () => (await (await pedir('GET', `/api/conversations/${conv.id}`)).json()).messages;
  const mandar = async (corpo) => eventos(await pedir('POST', `/api/conversations/${conv.id}/messages`, corpo));
  responder = (_c, res) => stream(res, ['Resposta ', 'boa.']);
  await mandar({ content: 'Pergunta um', mode: 'new' });
  const [p1, r1] = await mensagens();
  assert.equal(r1.content, 'Resposta boa.');

  responder = (_c, res) => json(res, 'fora do ar', 500);
  assert.ok((await mandar({ mode: 'regenerate', messageId: r1.id })).some((e) => e.type === 'error'));
  assert.deepEqual((await mensagens()).map((m) => m.id), [p1.id, r1.id], 'a resposta antiga ficou');
  assert.ok((await mandar({ mode: 'edit', messageId: p1.id, content: 'Pergunta nova' })).some((e) => e.type === 'error'));
  assert.deepEqual((await mensagens()).map((m) => m.content), ['Pergunta um', 'Resposta boa.']);
  assert.equal((await pedir('POST', `/api/conversations/${conv.id}/messages`, { mode: 'edit', messageId: p1.id, content: '  ' })).status, 400);
  assert.equal((await mensagens()).length, 2, 'edição vazia não apaga nada');

  responder = (_c, res) => stream(res, ['Outra resposta.']);
  await mandar({ mode: 'edit', messageId: p1.id, content: 'Pergunta nova' });
  assert.deepEqual((await mensagens()).map((m) => m.content), ['Pergunta nova', 'Outra resposta.']);
  await mandar({ mode: 'regenerate', messageId: (await mensagens())[1].id });
  assert.equal((await mensagens()).length, 2);
});

test('resposta cortada: o aviso aparece, fica salvo e não cai dentro do bloco de código', async () => {
  const conv = await (await pedir('POST', '/api/conversations', {})).json();
  responder = (_c, res) => stream(res, ['Veja:\n```js\nconst a = [1, 2'], 'length');
  const ev = await eventos(await pedir('POST', `/api/conversations/${conv.id}/messages`, { content: 'oi', mode: 'new' }));
  assert.ok(ev.some((e) => e.type === 'done'), JSON.stringify(ev));
  const final = ev.find((e) => e.type === 'done').message.content;
  assert.match(final, /const a = \[1, 2\n```\n\n\*\(A resposta chegou ao limite[^)]*Peça para continuar\.\)\*$/);
  responder = (_c, res) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Metade da resposta que a pessoa já estava lendo na tela. '.repeat(6) } }] })}\n\n`); setTimeout(() => res.destroy(), 200); };
  const ev2 = await eventos(await pedir('POST', `/api/conversations/${conv.id}/messages`, { content: 'e agora', mode: 'new' }));
  assert.match(ev2.find((e) => e.type === 'done').message.content, /Metade da resposta que[\s\S]*interrompida pelo provedor/);
});

// roda uma tarefa da Forja com um roteiro fixo; aoPasso roda no meio (é a pessoa mexendo nos arquivos durante a tarefa)
async function forja(projeto, roteiro, aoPasso = () => {}) {
  const s = await (await pedir('POST', '/api/codigo/sessoes', { pasta: projeto })).json();
  let i = 0;
  responder = (_c, res) => { aoPasso(i); json(res, JSON.stringify(roteiro[Math.min(i++, roteiro.length - 1)])); };
  const ev = await eventos(await pedir('POST', `/api/codigo/sessoes/${s.id}/tarefa`, { texto: 'troque o texto' }));
  return { ev, id: s.id, desfazer: async () => (await pedir('POST', `/api/codigo/sessoes/${s.id}/desfazer`, {})).json() };
}
const agir = (ferramenta, args) => ({ pensamento: 'x', acoes: [{ ferramenta, args }] });
const FIM = { pensamento: 'x', resposta: 'Terminei a troca pedida.' };

test('Desfazer nunca apaga o que a pessoa escreveu durante a tarefa', async () => {
  const p = novaPasta('desfazer');
  for (const f of ['a.txt', 'b.txt', 'c.txt']) writeFileSync(path.join(p, f), 'um\n');
  const { desfazer } = await forja(p, [
    agir('editar', { caminho: 'a.txt', procurar: 'um', substituir: 'dois' }),
    agir('editar', { caminho: 'b.txt', procurar: 'não existe', substituir: 'x' }),
    agir('editar', { caminho: 'c.txt', procurar: 'um', substituir: 'dois' }),
    agir('editar', { caminho: 'c.txt', procurar: 'dois', substituir: 'três' }), FIM], (i) => {
    if (i === 2) { writeFileSync(path.join(p, 'a.txt'), 'dois\nda pessoa\n'); writeFileSync(path.join(p, 'b.txt'), 'um\nda pessoa\n'); }
    if (i === 3) writeFileSync(path.join(p, 'c.txt'), 'dois\nda pessoa\n');
  });
  const r = await desfazer();
  assert.match(readFileSync(path.join(p, 'a.txt'), 'utf8'), /da pessoa/, 'mexido depois da Forja: fica');
  assert.match(readFileSync(path.join(p, 'b.txt'), 'utf8'), /da pessoa/, 'a Forja nem mudou este');
  assert.equal(readFileSync(path.join(p, 'c.txt'), 'utf8'), 'dois\nda pessoa\n', 'volta à versão da pessoa');
  assert.deepEqual(r.restaurados, ['c.txt']);
});

test('arquivo em Windows-1252 não tem os acentos estragados: a Forja recusa e explica', async () => {
  const p = novaPasta('acentos'), arq = path.join(p, 'antigo.txt'), bytes = Buffer.from('a\xe7\xe3o = 1\n', 'latin1');
  writeFileSync(arq, bytes);
  const { ev } = await forja(p, [agir('ler', { caminho: 'antigo.txt' }), agir('editar', { caminho: 'antigo.txt', procurar: '= 1', substituir: '= 2' }), agir('escrever', { caminho: 'antigo.txt', conteudo: 'x' }), FIM]);
  assert.ok(readFileSync(arq).equals(bytes));
  assert.equal(ev.filter((e) => e.tipo === 'resultado' && /não está em UTF-8/.test(e.saida)).length, 2);
});

test('comando que deixa um programa em segundo plano não prende a tarefa', { skip: process.platform !== 'win32' }, async () => {
  const p = novaPasta('fundo');
  // o programa se encerra sozinho em 20 s: o teste não deixa nada para trás
  writeFileSync(path.join(p, 'servidor.js'), "require('fs').writeFileSync('ligou.txt', 'x'); setTimeout(() => {}, 20000);");
  writeFileSync(path.join(p, 'liga.js'), "require('child_process').spawn(process.execPath, ['servidor.js'], { stdio: 'inherit', detached: true, windowsHide: true }).unref(); setTimeout(() => process.exit(0), 1500);");
  const inicio = Date.now();
  const { ev } = await forja(p, [agir('executar', { comando: 'node liga.js' }), FIM]);
  assert.ok(Date.now() - inicio < 18_000, `levou ${Date.now() - inicio} ms`);
  assert.ok(existsSync(path.join(p, 'ligou.txt')));
  assert.match(ev.find((e) => e.tipo === 'resultado').saida, /segundo plano/);
  await new Promise((r) => setTimeout(r, Math.max(0, 22_000 - (Date.now() - inicio)))); // solta a pasta
});

test('modo público: refazer o cadastro pendente de outra pessoa não troca a senha que ela confirma', async () => {
  const dados = novaPasta('publico');
  const pub = await subirServidorDeTeste({ DATA_DIR: dados, GYDE_ENV_FILE: path.join(dados, '.env'), GYDE_MODE: 'publico', EMAIL_DEV_CONSOLE: '1', FREELLMAPI_URL: 'http://127.0.0.1:1', OLLAMA_URL: 'http://127.0.0.1:1', FREELLMAPI_KEY: '' });
  try {
    let log = ''; pub.proc.stdout.on('data', (d) => { log += d; });
    const codigo = async () => { for (let i = 0; i < 100 && !/para dona@t\.test: \d{6}/.test(log); i++) await new Promise((r) => setTimeout(r, 50)); const c = log.match(/para dona@t\.test: (\d{6})/)[1]; log = ''; return c; };
    const mandar = (rota, corpo, c = '') => fetch(`${pub.base}/api/auth/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-gyde': '1', Cookie: c }, body: JSON.stringify({ email: 'dona@t.test', ...corpo }) });
    const cookieDe = (r) => r.headers.get('set-cookie').split(';')[0];
    const dona = cookieDe(await mandar('register', { name: 'Dona', password: 'senhadadona1' })); await codigo();
    await mandar('register', { name: 'Intruso', password: 'senhadooutro1' });
    const doIntruso = await codigo(); // chega no e-mail da dona, que digita sem saber
    assert.equal((await mandar('verify', { code: doIntruso }, dona)).status, 400);
    assert.equal((await mandar('login', { password: 'senhadooutro1' })).status, 403, 'a conta não foi confirmada com a senha do intruso');
    await codigo();
    const denovo = cookieDe(await mandar('register', { name: 'Dona', password: 'senhadadona1' }));
    assert.equal((await mandar('verify', { code: await codigo() }, denovo)).status, 200);
    assert.equal((await mandar('login', { password: 'senhadadona1' })).status, 200);
  } finally { pub.proc.kill(); if (pub.proc.exitCode === null) await new Promise((r) => pub.proc.once('exit', r)); }
});
