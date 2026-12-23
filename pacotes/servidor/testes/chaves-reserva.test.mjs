// Mais de uma chave da mesma empresa: uma em uso e as outras de reserva. A reserva só entra quando a empresa RECUSA a chave
// em uso; no limite de uso ninguém troca de chave (somar cotas contornaria o limite grátis).
import { mock, test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { migrar } from '../banco.ts';
import { chaveDe, chavesDe, foiRecusada, lerEnv, recusouChave } from '../ia/chaves.ts';
import { criarConexoes, setupConexoes } from '../ia/conexoes.ts';
import { criarDesempenho } from '../ia/desempenho.ts';
import { criarPesquisa } from '../ia/pesquisa.ts';
import { PROVEDORES_GRATIS } from '../ia/provedores-gratis.ts';
import { criarProvedores } from '../provedores.ts';
import { redigir } from '../seguranca.ts';
import { apagarSeguro } from '../../../ferramentas/limpeza-segura.mjs';
import { subirServidorDeTeste } from './subir-servidor.mjs';

// cada teste usa chaves próprias: a recusa fica anotada por chave
let n = 0;
const chave = (tipo) => `nvapi-${tipo}${String(++n).padStart(3, '0')}${'x'.repeat(24)}`;
const recusas = {
  morta: [403, { status: 403, title: 'Forbidden', detail: 'Authorization failed' }], // como a NVIDIA responde
  google: [400, [{ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } }]], // como o Google
  cheia: [429, { error: { message: 'Too Many Requests' } }],
  censura: [403, { error: { message: 'Your input was flagged by moderation' } }],
  modelo: [403, { error: { message: 'You are not authorized to access this model' } }],
};
const usadas = [];
let segura = null; // promessa que segura as recusas, para dois pedidos caírem na mesma chave
const falso = http.createServer(async (req, res) => {
  const c = (req.headers.authorization ?? '').replace('Bearer ', '');
  if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'a/modelo' }] }));
  for await (const _ of req);
  usadas.push(c);
  const recusa = Object.entries(recusas).find(([tipo]) => c.includes(tipo))?.[1];
  if (recusa && segura) await segura;
  res.writeHead(recusa?.[0] ?? 200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(recusa?.[1] ?? { choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] }));
});
await new Promise((ok) => falso.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${falso.address().port}`;
process.env.GYDE_URL_NVIDIA = process.env.GYDE_URL_GROQ = url;
after(() => { falso.close(); for (const v of ['GYDE_URL_NVIDIA', 'GYDE_URL_GROQ', 'NVIDIA_API_KEY', 'GROQ_API_KEY']) delete process.env[v]; });
beforeEach(() => { usadas.length = 0; segura = null; delete process.env.NVIDIA_API_KEY; delete process.env.GROQ_API_KEY; });

const db = new DatabaseSync(':memory:'); migrar(db);
const desempenho = criarDesempenho(db);
const { router } = criarProvedores({ routerUrl: 'http://127.0.0.1:1', routerKey: '', ollamaUrl: 'http://127.0.0.1:1', ollamaModelo: 'nenhum', modo: 'online', desempenho });
const pedir = (modelo = 'nvidia:a/modelo') => router('/v1/chat/completions', { method: 'POST', body: JSON.stringify({ model: modelo, messages: [{ role: 'user', content: 'oi' }] }) });
const salvar = (...chaves) => { process.env.NVIDIA_API_KEY = chaves.join(','); return chaves; };

test('.env com a mesma chave em várias linhas: todas valem, e a última (a que já valia) fica na frente', () => {
  const env = lerEnv('# minhas chaves\nNVIDIA_API_KEY=um\nPORT=1\nNVIDIA_API_KEY="dois"\r\nPORT=2\nNVIDIA_API_KEY=um\nGROQ_API_KEY=so-uma\n');
  assert.equal(env.NVIDIA_API_KEY, 'um,dois');
  assert.equal(env.GROQ_API_KEY, 'so-uma');
  assert.equal(env.PORT, '2', 'o que não é chave continua valendo a última linha');
  assert.equal(lerEnv('NVIDIA_API_KEY="um","dois"\n').NVIDIA_API_KEY, 'um,dois', 'aspas em cada chave');
  process.env.NVIDIA_API_KEY = ' a , b,,a ';
  assert.deepEqual(chavesDe('NVIDIA_API_KEY'), ['a', 'b']);
});

test('chave recusada: a reserva responde no mesmo pedido, e os próximos já vão direto nela', async () => {
  for (const tipo of ['morta', 'google']) {
    usadas.length = 0;
    const [a, b] = salvar(chave(tipo), chave('boa'));
    const modelo = `nvidia:a/${tipo}`;
    assert.equal((await pedir(modelo)).status, 200);
    await pedir(modelo);
    assert.deepEqual(usadas, [a, b, b], tipo);
    assert.equal(desempenho.estatistica(modelo).falhas, 0, 'a recusa é da chave, não do modelo');
    assert.equal(chaveDe('NVIDIA_API_KEY'), b);
  }
});

test('limite de uso e recusa por outro motivo não trocam de chave', async () => {
  for (const tipo of ['cheia', 'censura', 'modelo']) {
    usadas.length = 0;
    const [a] = salvar(chave(tipo), chave('boa'));
    await assert.rejects(pedir());
    assert.deepEqual(usadas, [a], tipo);
    assert.equal(chaveDe('NVIDIA_API_KEY'), a);
  }
});

test('dois pedidos ao mesmo tempo com a chave recusada: os dois passam para a reserva, e ela continua valendo', async () => {
  const [a, b, c] = salvar(chave('morta'), chave('boa'), chave('boa'));
  const solta = Promise.withResolvers();
  segura = solta.promise;
  const juntos = [pedir(), pedir()];
  while (usadas.length < 2) await new Promise((ok) => setTimeout(ok, 5));
  solta.resolve();
  assert.deepEqual((await Promise.all(juntos)).map((r) => r.status), [200, 200]);
  assert.deepEqual(usadas, [a, a, b, b]);
  assert.ok(!foiRecusada(b) && !foiRecusada(c));
});

test('todas recusadas: cada uma é tentada uma vez, o aviso diz o que fazer e o modelo não leva a culpa', async () => {
  const [a, b] = salvar(chave('morta'), chave('morta'));
  await assert.rejects(pedir('nvidia:a/todas'), (e) => /A NVIDIA recusou a chave.*Conectar IA/.test(e.message) && !e.message.includes('Authorization'));
  assert.deepEqual(usadas, [a, b]);
  assert.equal(desempenho.estatistica('nvidia:a/todas'), null);
});

test('só é recusa de chave quando a empresa fala da chave', () => {
  assert.ok(recusouChave(401, ''));
  assert.ok(recusouChave(403, 'Authorization failed'));
  assert.ok(recusouChave(400, 'Invalid Auth key.'));
  assert.ok(!recusouChave(403, 'The model `x` is blocked at the project level.'));
  assert.ok(!recusouChave(403, 'You are not authorized to access this model'));
  assert.ok(!recusouChave(400, 'messages[1].content must be a string'));
  assert.ok(!recusouChave(429, 'API key over quota'));
});

test('empresa com todas as chaves recusadas sai da fila quando outra pode responder; sozinha, fica', async () => {
  const medicoes = { em: null, modelos: { 'nvidia:a/modelo': { via: [], categorias: {} }, 'groq:a/modelo': { via: [], categorias: {} } } };
  const c = criarConexoes({ medicoes });
  salvar(chave('morta'));
  await assert.rejects(pedir());
  assert.deepEqual(c.extras().map((e) => e.id), ['nvidia']);
  process.env.GROQ_API_KEY = 'gsk_boa';
  assert.deepEqual(c.extras().map((e) => e.id), ['groq']);
  // a recusa pode ter sido passageira: depois do descanso ela volta para a fila
  mock.timers.enable({ apis: ['Date'], now: Date.now() + 11 * 60_000 });
  try { assert.deepEqual(c.extras().map((e) => e.id).sort(), ['groq', 'nvidia']); } finally { mock.timers.reset(); }
});

test('modelo bloqueado para a conta (403) conta como falha do modelo, e "Testar de novo" não põe a culpa na chave', async () => {
  const [a] = salvar(chave('modelo'));
  await assert.rejects(pedir('nvidia:a/bloqueado'));
  assert.equal(desempenho.estatistica('nvidia:a/bloqueado').falhas, 1);
  const c = criarConexoes({ medicoes: { em: null, modelos: {} } });
  await c.testar(PROVEDORES_GRATIS.find((p) => p.id === 'nvidia'), a);
  assert.ok(!foiRecusada(a));
});

test('pesquisa na internet: com a primeira chave do Groq recusada, usa a reserva', async () => {
  const pedidos = [];
  process.env.GROQ_API_KEY = 'gsk_recusada1,gsk_boa1';
  const buscar = async (_url, init) => {
    pedidos.push(init.headers.Authorization);
    if (init.headers.Authorization.includes('recusada')) return new Response('{"error":{"message":"Invalid API Key"}}', { status: 401 });
    return new Response(JSON.stringify({ choices: [{ message: { executed_tools: [{ name: 'browser.open', search_results: { results: [{ url: 'https://exemplo.org/a', title: 'A', content: 'texto da página '.repeat(20) }] } }] } }] }));
  };
  const achado = await criarPesquisa({ buscar }).pesquisar('o que é?', new AbortController().signal);
  assert.equal(achado.onde, 'internet');
  assert.deepEqual(pedidos, ['Bearer gsk_recusada1', 'Bearer gsk_boa1']);
});

test('cada chave de uma lista some dos textos, sozinha ou junto', () => {
  const [a, b] = salvar(`abc${'1'.repeat(12)}`, `def${'2'.repeat(12)}`);
  for (const t of [a, b, `${a},${b}`]) assert.ok(!redigir(`erro com ${t} no meio`).match(/abc1|def2/), t);
});

test('Conectar IA: a segunda chave vira reserva, "Testar de novo" confere todas e a chave nunca volta', async (t) => {
  const app = express(); app.use(express.json());
  const conexoes = criarConexoes({ medicoes: { em: null, modelos: {} } });
  setupConexoes(app, { conexoes, asyncRoute: (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next), aoMudar: () => {},
    gravarNoEnv: (pares) => { for (const [k, v] of Object.entries(pares)) if (v === null) delete process.env[k]; else process.env[k] = v; } });
  const srv = app.listen(0, '127.0.0.1');
  await new Promise((ok) => srv.once('listening', ok));
  t.after(() => srv.close());
  const respostas = [];
  const testar = async (corpo = {}) => {
    const r = await fetch(`http://127.0.0.1:${srv.address().port}/api/ia/conexoes/nvidia/testar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
    respostas.push(await r.text());
    const j = JSON.parse(respostas.at(-1));
    return { ...j, nvidia: j.conexoes.provedores.find((p) => p.id === 'nvidia') };
  };
  const a = chave('boa'), b = chave('boa'), ruim = chave('morta');
  await testar({ chave: a });
  const segunda = await testar({ chave: b });
  assert.equal(segunda.ok, true);
  assert.deepEqual([segunda.nvidia.conectado, segunda.nvidia.chaves, segunda.nvidia.recusadas], [true, 2, 0]);
  assert.deepEqual(chavesDe('NVIDIA_API_KEY'), [a, b], 'a que já estava em uso continua na frente');
  assert.equal((await testar({ chave: a })).nvidia.chaves, 2, 'a mesma chave não entra duas vezes');
  assert.equal((await testar({ chave: ruim })).ok, false);
  assert.deepEqual(chavesDe('NVIDIA_API_KEY'), [a, b], 'chave recusada não é salva');
  salvar(ruim, b);
  const todas = await testar();
  assert.equal(todas.ok, true);
  assert.match(todas.mensagem, /1 de 2 chaves/);
  assert.equal(todas.nvidia.recusadas, 1);
  assert.equal(chaveDe('NVIDIA_API_KEY'), b);
  salvar(ruim);
  const nenhuma = (await testar()).nvidia;
  assert.deepEqual([nenhuma.chaves, nenhuma.recusadas], [1, 1], 'nenhuma chave salva funciona: a tela precisa dizer');
  assert.ok(![a, b, ruim].some((c) => respostas.join().includes(c)));
});

test('servidor de verdade: linhas repetidas no .env viram uma só, sem perder nenhuma chave', async () => {
  const pasta = mkdtempSync(path.join(tmpdir(), 'gyde-chaves-')), arquivo = path.join(pasta, '.env');
  const [a, b, c] = [chave('boa'), chave('boa'), chave('boa')];
  writeFileSync(arquivo, `NVIDIA_API_KEY=${a}\nOUTRA=fica\nNVIDIA_API_KEY=${b}\n`);
  const { proc, base } = await subirServidorDeTeste({ DATA_DIR: pasta, GYDE_ENV_FILE: arquivo, GYDE_MODE: '', FREELLMAPI_URL: 'http://127.0.0.1:1', OLLAMA_URL: 'http://127.0.0.1:1', FREELLMAPI_KEY: '', GYDE_IA_SO: '' });
  try {
    const cab = { 'Content-Type': 'application/json', 'x-gyde': '1' };
    const conta = { name: 'Ana', email: 'ana@t.test', password: 'senha12345' };
    await fetch(`${base}/api/auth/register`, { method: 'POST', headers: cab, body: JSON.stringify(conta) });
    const cookie = (await fetch(`${base}/api/auth/login`, { method: 'POST', headers: cab, body: JSON.stringify(conta) })).headers.get('set-cookie').split(';')[0];
    const estado = await (await fetch(`${base}/api/ia/conexoes`, { headers: { ...cab, Cookie: cookie } })).json();
    assert.equal(estado.provedores.find((p) => p.id === 'nvidia').chaves, 2);
    const r = await fetch(`${base}/api/ia/conexoes/nvidia/testar`, { method: 'POST', headers: { ...cab, Cookie: cookie }, body: JSON.stringify({ chave: c }) });
    const texto = await r.text();
    assert.equal(JSON.parse(texto).ok, true, texto);
    assert.ok(![a, b, c].some((x) => texto.includes(x)));
    assert.deepEqual(readFileSync(arquivo, 'utf8').trim().split('\n'), ['OUTRA=fica', `NVIDIA_API_KEY=${b},${a},${c}`]);
  } finally {
    proc.kill(); if (proc.exitCode === null) await new Promise((ok) => proc.once('exit', ok));
    apagarSeguro(pasta);
  }
});
