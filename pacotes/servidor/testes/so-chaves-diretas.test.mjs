// Quem só cola uma chave grátis na tela (sem o FreeLLMAPI) tem o Gyde inteiro: título, memória, "Mostrar o erro" e o agente
// do navegador. O provedor falso age como os modelos que raciocinam antes de responder: com limite curto de tokens, tudo
// vai para o raciocínio e o texto vem vazio.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { subirServidorDeTeste } from './subir-servidor.mjs';
import { lerMedicoes } from '../ia/catalogo.ts';
import { PROVEDORES_GRATIS } from '../ia/provedores-gratis.ts';

const medidos = Object.entries(lerMedicoes().modelos);
const provedor = PROVEDORES_GRATIS.find((p) => p.naTela && medidos.some(([id, m]) => id.startsWith(`${p.id}:`) && m.categorias.visao?.acertos));
const modelos = medidos.filter(([id]) => id.startsWith(`${provedor.id}:`)).map(([id]) => id.slice(provedor.id.length + 1));
const PRECISA = 1500; // tokens que este "modelo" gasta pensando antes de escrever

const respostas = [
  [/Dê um título/, 'Estudos à noite'],
  [/Você extrai fatos/, '{"fatos":["Estuda à noite, depois do trabalho"]}'],
  [/print de tela de alguém aprendendo/, '{"achou":true,"x":10,"y":20,"largura":30,"altura":8,"explicacao":"A variável total não foi criada antes de ser usada."}'],
  [/modo agente do Gyde/, '{"explicacao":"Abro a busca.","acao":{"tipo":"clicar","alvo":1},"confirmar":false}'],
];
const falso = http.createServer(async (req, res) => {
  const json = (corpo) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(corpo)); };
  if (req.url.endsWith('/models')) return json({ data: modelos.map((id) => ({ id })) });
  let bruto = '';
  for await (const p of req) bruto += p;
  const corpo = JSON.parse(bruto);
  if (corpo.stream) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Combinado: vou lembrar que você estuda à noite, depois do trabalho.' } }] })}\n\n`);
    return res.end('data: [DONE]\n\n');
  }
  const texto = respostas.find(([re]) => re.test(String(corpo.messages[0].content)))?.[1] ?? 'resposta';
  const cabe = (corpo.max_tokens ?? Infinity) > PRECISA;
  json({ choices: [{ finish_reason: cabe ? 'stop' : 'length', message: { role: 'assistant', content: cabe ? texto : null, reasoning_content: 'The user wants...' } }] });
});
await new Promise((ok) => falso.listen(0, '127.0.0.1', ok));
const pasta = mkdtempSync(path.join(tmpdir(), 'gyde-direto-'));
const { proc, base } = await subirServidorDeTeste({
  DATA_DIR: pasta, GYDE_DESKTOP: '1', GYDE_ENV_FILE: path.join(pasta, '.env'), FREELLMAPI_URL: 'http://127.0.0.1:1', OLLAMA_URL: 'http://127.0.0.1:1', FREELLMAPI_KEY: '',
  ...Object.fromEntries(PROVEDORES_GRATIS.map((p) => [p.chaveEnv, ''])), [provedor.chaveEnv]: 'chave-de-teste', [`GYDE_URL_${provedor.id.toUpperCase()}`]: `http://127.0.0.1:${falso.address().port}/v1`,
});
after(async () => { falso.close(); proc.kill(); if (proc.exitCode === null) await new Promise((r) => proc.once('exit', r)); rmSync(pasta, { recursive: true, force: true }); });

let cookie = '';
const pedir = (metodo, rota, corpo) => fetch(base + rota, { method: metodo, headers: { 'Content-Type': 'application/json', 'x-gyde': '1', Cookie: cookie }, ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }) });
await pedir('POST', '/api/auth/register', { name: 'Ana', email: 'ana@t.test', password: 'senha12345' });
cookie = (await pedir('POST', '/api/auth/login', { email: 'ana@t.test', password: 'senha12345' })).headers.get('set-cookie').split(';')[0];

test('só chave direta: a conversa ganha título e o Gyde lembra o que a pessoa contou', async () => {
  const { id } = await (await pedir('POST', '/api/conversations', {})).json();
  const eventos = await (await pedir('POST', `/api/conversations/${id}/messages`, { content: 'Lembre que eu estudo à noite, depois do trabalho.', mode: 'new', model: 'gyde-1' })).text();
  assert.match(eventos, /"type":"title","title":"Estudos à noite"/, eventos.slice(-300));
  let itens = [];
  for (let i = 0; i < 40 && !itens.length; i++) { await new Promise((r) => setTimeout(r, 100)); itens = (await (await pedir('GET', '/api/memoria')).json()).itens; } // aprende em segundo plano
  assert.deepEqual(itens.map((m) => m.text), ['Estuda à noite, depois do trabalho']);
});

test('só chave direta: "Mostrar o erro" num print e o agente do navegador funcionam', async () => {
  const r = await pedir('POST', '/api/apontar', { imagem: 'data:image/png;base64,iVBORw0KGgo=', pergunta: 'o que é isso?' });
  const erro = await r.json();
  assert.equal(r.status, 200, JSON.stringify(erro));
  assert.deepEqual(erro.regiao, { x: 10, y: 20, largura: 30, altura: 8 });
  const passo = await pedir('POST', '/api/agente/passo', { objetivo: 'buscar tênis', pagina: { titulo: 'Loja', url: 'https://loja.exemplo', elementos: [{ n: 1, desc: 'botão Buscar' }], texto: '' }, historico: [] });
  const acao = await passo.json();
  assert.equal(passo.status, 200, JSON.stringify(acao));
  assert.deepEqual(acao.acao, { tipo: 'clicar', alvo: 1 });
});

test('só chave direta: o uso não mostra falhas de modelos que a pessoa não conectou', async () => {
  const { gyde } = await (await pedir('GET', '/api/uso')).json();
  assert.doesNotMatch(JSON.stringify(gyde), /"(falhas|chamadasFalhas)":[1-9]|"resultado":"(?!ok)/);
});
