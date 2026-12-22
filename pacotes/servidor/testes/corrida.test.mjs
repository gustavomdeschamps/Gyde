// Corrida entre dois modelos: quem começou não mostra nada, o próximo da fila começa junto e a pessoa lê o primeiro que
// escrever. Provedor falso por HTTP, com o caminho inteiro do app (provedores, desempenho e orquestrador).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { migrar } from '../banco.ts';
import { criarProvedores } from '../provedores.ts';
import { criarCatalogo } from '../ia/catalogo.ts';
import { criarDesempenho } from '../ia/desempenho.ts';
import { criarOrquestrador } from '../ia/orquestrador.ts';

const MUDO = 2000, PENSANDO = 4000; // folga para computador ocupado: os testes rodam juntos, então isso não soma
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ate = async (ok) => { for (let i = 0; i < 200 && !ok(); i++) await dormir(25); };
const TEXTO = { A: 'Resposta do modelo A, com texto suficiente para passar do filtro.', B: 'Resposta do modelo B, com texto suficiente para passar do filtro.', C: 'Resposta do modelo C, com texto suficiente para passar do filtro.' };

// montar o banco segura o processo: feito antes, para não atrasar os relógios dos testes, que rodam juntos
const bancos = Array.from({ length: 12 }, () => { const db = new DatabaseSync(':memory:'); migrar(db); return db; });

// cada modelo é uma função que recebe a "caneta" da resposta
async function montar(t, modelos) {
  const pedidos = [], cortados = [];
  const avisos = Object.fromEntries(Object.keys(modelos).map((m) => [m, Promise.withResolvers()]));
  const chegou = (m) => avisos[m].promise; // o pedido para este modelo chegou ao provedor
  const srv = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (d) => { corpo += d; });
    req.on('end', async () => {
      if (!corpo) return res.end('{}');
      const { model } = JSON.parse(corpo);
      pedidos.push(model);
      avisos[model].resolve();
      res.on('close', () => { if (!res.writableFinished) cortados.push(model); });
      const pedaco = (delta) => res.write(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
      await modelos[model]({
        chegou,
        recusar: (status, cabecalhos = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...cabecalhos }); res.end('{"error":{"message":"falso"}}'); },
        aceitar: () => { res.writeHead(200, { 'Content-Type': 'text/event-stream', 'x-routed-via': `via/${model}` }); res.flushHeaders(); },
        pensar: () => pedaco({ reasoning_content: 'pensando' }),
        escrever: async (texto = TEXTO[model], partes = 4) => { for (let i = 0; i < partes; i++) { pedaco({ content: texto.slice((texto.length * i) / partes, (texto.length * (i + 1)) / partes) }); await dormir(5); } res.end('data: [DONE]\n\n'); },
      });
    });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  t.after(() => { srv.closeAllConnections(); srv.close(); }); // mesmo se o teste falhar, o processo termina
  const desempenho = criarDesempenho(bancos.pop());
  const url = `http://127.0.0.1:${srv.address().port}`;
  process.env.GYDE_URL_MISTRAL = url; // "mistral:C" também cai neste servidor falso, como se fosse outra empresa
  process.env.MISTRAL_API_KEY = 'falsa';
  const provedores = criarProvedores({ routerUrl: url, routerKey: 'teste', ollamaUrl: 'http://127.0.0.1:1', ollamaModelo: 'nenhum', modo: 'online', desempenho });
  const catalogo = criarCatalogo({ router: provedores.router, desempenho, medicoes: { em: null, modelos: {} } });
  const orq = criarOrquestrador({ router: provedores.router, provedores, catalogo, desempenho, esperas: { mudo: MUDO, pensando: PENSANDO } });
  const status = [];
  let tela = '';
  const rodar = (extra = {}, signal = new AbortController().signal) => orq.executar(
    { estrategia: 'direta', motivo: 'teste', principal: Object.keys(modelos), apoio: [], categorias: [], classificacao: { tarefa: 'geral', complexidade: 1 }, ...extra },
    { mensagens: [{ role: 'user', content: 'oi' }], signal, aoEscrever: (t) => { tela += t; }, aoStatus: (t) => status.push(t) });
  return { rodar, chegou, pedidos, cortados, desempenho, status, tela: () => tela };
}

describe('corrida entre dois modelos', { concurrency: true }, () => {
test('o primeiro travou: o segundo começa junto, responde, e só o texto dele aparece', async (t) => {
  const c = await montar(t, { A: () => {}, B: async (r) => { r.aceitar(); await r.escrever(); } });
  const inicio = Date.now(), r = await c.rodar();
  assert.equal(c.tela(), TEXTO.B);
  assert.ok(Date.now() - inicio < 10_000, 'não esperou o prazo do primeiro');
  assert.deepEqual([r.modelo, r.modelos, r.chamadas], ['via/B', ['via/B'], 2], 'quem perdeu não aparece como autor');
  assert.equal(c.status.length, 1, 'a pessoa fica sabendo que outro foi chamado');
  await ate(() => c.cortados.length >= 1);
  assert.deepEqual(c.cortados, ['A'], 'o pedido travado é cancelado');
  assert.equal(c.desempenho.disponivel('A'), false, 'e o modelo descansa');
  assert.equal(c.desempenho.estatistica('B').taxaOk, 1);
});

test('o primeiro aceita e não manda nada: também conta como fora do ar', async (t) => {
  const c = await montar(t, { A: (r) => { r.aceitar(); }, B: async (r) => { r.aceitar(); await r.escrever(); } });
  await c.rodar();
  assert.equal(c.tela(), TEXTO.B);
  assert.equal(c.desempenho.disponivel('A'), false);
  assert.equal(c.desempenho.estatistica('A').chamadas, 1);
});

test('o primeiro era só lento: ele ainda vence se escrever antes, e a reserva não conta para as medições', async (t) => {
  const c = await montar(t, { A: async (r) => { await r.chegou('B'); r.aceitar(); await r.escrever(); }, B: (r) => { r.aceitar(); } });
  const r = await c.rodar();
  assert.equal(c.tela(), TEXTO.A);
  assert.deepEqual(c.pedidos, ['A', 'B']);
  assert.deepEqual(r.modelos, ['via/A']);
  await ate(() => c.cortados.length >= 1);
  assert.deepEqual(c.cortados, ['B']);
  assert.equal(c.desempenho.estatistica('B'), null);
  assert.equal(c.desempenho.estatistica('A').taxaOk, 1);
});

test('quem está raciocinando ganha mais tempo antes de a reserva entrar', async (t) => {
  const c = await montar(t, { A: async (r) => { r.aceitar(); r.pensar(); await dormir(MUDO * 1.5); await r.escrever(); }, B: async (r) => { r.aceitar(); await r.escrever(); } });
  await c.rodar();
  assert.equal(c.tela(), TEXTO.A);
  assert.deepEqual(c.pedidos, ['A']);
});

test('raciocinou demais: a reserva responde e o primeiro fica anotado como lento, não como fora do ar', async (t) => {
  const c = await montar(t, { A: (r) => { r.aceitar(); r.pensar(); }, B: async (r) => { r.aceitar(); await r.escrever(); } });
  await c.rodar();
  assert.equal(c.tela(), TEXTO.B);
  const visto = c.desempenho.estatistica('A');
  assert.deepEqual([visto.taxaOk, visto.falhas], [1, 0]);
  assert.ok(visto.ms >= PENSANDO - 20, `${visto.ms} ms`);
  assert.equal(c.desempenho.disponivel('A'), true);
});

test('a reserva bate no limite enquanto o primeiro pensa: o primeiro termina, e ninguém mais é chamado', async (t) => {
  const c = await montar(t, {
    A: async (r) => { await r.chegou('B'); await dormir(MUDO / 2); r.aceitar(); await r.escrever(); },
    B: (r) => r.recusar(429, { 'x-ratelimit-limit': '120', 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.ceil(Date.now() / 1000) + 60) }),
    C: async (r) => { r.aceitar(); await r.escrever(); },
  });
  await c.rodar();
  assert.equal(c.tela(), TEXTO.A);
  assert.deepEqual(c.pedidos, ['A', 'B']);
});

test('os dois escrevem ao mesmo tempo: a pessoa lê um texto só, inteiro', async (t) => {
  const c = await montar(t, { A: async (r) => { await r.chegou('B'); r.aceitar(); await r.escrever(TEXTO.A, 20); }, B: async (r) => { r.aceitar(); await r.escrever(TEXTO.B, 20); } });
  const r = await c.rodar();
  assert.ok([TEXTO.A, TEXTO.B].includes(c.tela()), c.tela());
  assert.equal(r.texto, c.tela());
  assert.equal(r.modelos.length, 1);
});

test('os dois falham: a fila continua com o terceiro', async (t) => {
  const c = await montar(t, { A: async (r) => { await r.chegou('B'); r.recusar(500); }, B: async (r) => { await dormir(200); r.recusar(500); }, C: async (r) => { r.aceitar(); await r.escrever(); } });
  await c.rodar();
  assert.equal(c.tela(), TEXTO.C);
  assert.deepEqual(c.pedidos, ['A', 'B', 'C']);
});

test('Parar com dois no ar: os dois param, nada aparece e nada conta contra eles', async (t) => {
  const soltos = [];
  const guardar = (e) => soltos.push(e);
  process.on('unhandledRejection', guardar);
  const c = await montar(t, { A: (r) => { r.aceitar(); }, B: () => {}, C: async (r) => { r.aceitar(); await r.escrever(); } });
  const controle = new AbortController();
  void c.chegou('B').then(() => controle.abort());
  await assert.rejects(c.rodar({}, controle.signal), { name: 'AbortError' });
  await ate(() => c.cortados.length >= 2);
  assert.deepEqual([c.pedidos, c.cortados.sort(), c.tela()], [['A', 'B'], ['A', 'B'], '']);
  assert.deepEqual([c.desempenho.estatistica('A'), c.desempenho.estatistica('B')], [null, null]);
  assert.deepEqual(soltos, []);
  process.off('unhandledRejection', guardar);
});

test('um modelo só na fila: a demora não derruba nem avisa que chamou outro', async (t) => {
  const c = await montar(t, { A: async (r) => { await dormir(MUDO * 1.5); r.aceitar(); await r.escrever(); } });
  await c.rodar();
  assert.deepEqual([c.tela(), c.pedidos, c.status], [TEXTO.A, ['A'], []]);
});

test('dois mudos ao mesmo tempo: o mais antigo dá lugar ao terceiro, sem esperar o prazo inteiro', async (t) => {
  const c = await montar(t, { A: () => {}, B: () => {}, C: async (r) => { r.aceitar(); await r.escrever(); } });
  const inicio = Date.now();
  await c.rodar();
  assert.deepEqual([c.tela(), c.pedidos], [TEXTO.C, ['A', 'B', 'C']]);
  assert.ok(Date.now() - inicio < 10_000, `${Date.now() - inicio} ms`);
  await ate(() => c.cortados.length >= 2);
  assert.deepEqual(c.cortados.sort(), ['A', 'B']);
  assert.deepEqual([c.desempenho.disponivel('A'), c.desempenho.disponivel('B')], [false, false]);
});

test('quem travou costuma levar o provedor junto: a reserva vem de outro provedor', async (t) => {
  const c = await montar(t, { A: () => {}, B: async (r) => { r.aceitar(); await r.escrever(); }, C: async (r) => { r.aceitar(); await r.escrever(); } });
  await c.rodar({ principal: ['A', 'B', 'mistral:C'] });
  assert.deepEqual([c.tela(), c.pedidos], [TEXTO.C, ['A', 'C']]);
});
});
