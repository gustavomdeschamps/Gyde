// Ordem dos modelos: amostra pequena, o mesmo modelo por dois caminhos, reserva em outra empresa e quem lê imagem.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarCatalogo } from '../ia/catalogo.ts';
import { criarConexoes } from '../ia/conexoes.ts';
import { completar, semModelo } from '../motor.ts';

const med = (acertos, respondidas, ms = 1000, semResposta = 0) => ({ acertos, respondidas, semResposta, ms });
const extrasDe = (modelos) => {
  const por = new Map();
  for (const id of Object.keys(modelos)) if (id.includes(':')) { const [p, m] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)]; por.set(p, [...(por.get(p) ?? []), { id: m }]); }
  return [...por].map(([id, ms]) => ({ id, url: 'http://x', chaveEnv: 'X_API_KEY', modelos: ms }));
};
// sem lista do FreeLLMAPI: os nomes sem prefixo contam como existentes
const catalogo = (modelos, extra = {}) => criarCatalogo({ router: async () => { throw new Error('sem rede'); }, medicoes: { em: null, modelos }, extras: extrasDe(modelos), ...extra });

test('amostra pequena: com o mesmo acerto na tarefa, vai na frente quem acertou mais no resto', () => {
  const c = catalogo({
    'nvidia:a/pequeno': { via: ['nvidia/a/pequeno'], categorias: { conversa: med(4, 4, 500), codigo: med(5, 20, 500) } },
    'nvidia:a/grande': { via: ['nvidia/a/grande'], categorias: { conversa: med(4, 4, 1200), codigo: med(19, 20, 1200) } },
  }, { apenas: ['nvidia'] });
  assert.deepEqual(c.cadeia(['conversa']), ['nvidia:a/grande', 'nvidia:a/pequeno']);
});

test('amostra grande na tarefa vale mais que o desempenho no resto', () => {
  const c = catalogo({
    'nvidia:a/geral': { via: ['nvidia/a/geral'], categorias: { sql: med(9, 20), codigo: med(40, 40) } },
    'nvidia:a/de-sql': { via: ['nvidia/a/de-sql'], categorias: { sql: med(19, 20), codigo: med(20, 40) } },
  }, { apenas: ['nvidia'] });
  assert.equal(c.cadeia(['sql'])[0], 'nvidia:a/de-sql');
});

test('o mesmo modelo da mesma empresa ocupa um lugar só; no empate, o caminho direto', () => {
  const c = catalogo({
    'gpt-x': { via: ['groq/openai/gpt-x'], categorias: { codigo: med(6, 6) } },
    'groq:openai/gpt-x': { via: ['groq/openai/gpt-x'], categorias: { codigo: med(6, 6) } },
    outro: { via: ['cohere/outro'], categorias: { codigo: med(4, 6) } },
  });
  assert.deepEqual(c.cadeia(['codigo']), ['groq:openai/gpt-x', 'outro', 'auto']);
});

test('a fila nunca fica presa a uma empresa quando outra também pode responder', () => {
  const modelos = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map((n) => [`nvidia:x/${n}`, { via: [`nvidia/x/${n}`], categorias: { codigo: med(6, 6) } }]));
  const comReserva = { ...modelos, 'groq:y/pior': { via: ['groq/y/pior'], categorias: { codigo: med(4, 6) } }, 'groq:y/errado': { via: ['groq/y/errado'], categorias: { codigo: med(0, 6) } } };
  assert.deepEqual(catalogo(comReserva, { apenas: ['nvidia', 'groq'] }).cadeia(['codigo']), ['nvidia:x/a', 'nvidia:x/b', 'nvidia:x/c', 'nvidia:x/d', 'groq:y/pior'], 'o último lugar é da outra empresa');
  assert.equal(catalogo(modelos, { apenas: ['nvidia'] }).cadeia(['codigo']).length, 5, 'só uma empresa conectada: todos os lugares são dela');
  // pelo FreeLLMAPI, quem conta é a empresa que atende de verdade
  const livres = Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((n) => [n, { via: [`nvidia/x/${n}`], categorias: { codigo: med(6, 6) } }]));
  const c = catalogo({ ...livres, pior: { via: ['cohere/pior'], categorias: { codigo: med(4, 6) } } });
  assert.deepEqual(c.cadeia(['codigo']), ['a', 'b', 'c', 'd', 'pior', 'auto']);
  assert.equal(c.empresaDe('pior'), 'cohere');
  assert.equal(c.empresaDe('groq:qualquer/um'), 'groq');
});

test('modelo que lê imagem mas não pôde ser medido fica depois dos medidos; quem não lê nunca entra', () => {
  process.env.NVIDIA_API_KEY = 'x';
  try {
    const medicoes = { em: null, modelos: {
      'nvidia:nvidia/nemotron-9-super-vl': { via: ['nvidia/nvidia/nemotron-9-super-vl'], categorias: { visao: med(0, 0, null, 8), codigo: med(20, 20) } },
      'nvidia:nvidia/nemotron-9-texto': { via: ['nvidia/nvidia/nemotron-9-texto'], categorias: { visao: med(0, 0, null, 2), codigo: med(20, 20) } },
      'gemini-x': { via: ['google/gemini-x'], categorias: { visao: med(8, 8), codigo: med(10, 20) } },
    } };
    const con = criarConexoes({ medicoes });
    const router = async () => { throw new Error('sem rede'); };
    const ver = (apenas) => criarCatalogo({ router, medicoes, extras: con.extras, apenas }).cadeia(['visao'], { precisaVisao: true });
    assert.deepEqual(ver(null), ['gemini-x', 'nvidia:nvidia/nemotron-9-super-vl', 'auto']);
    assert.deepEqual(ver(['nvidia']), ['nvidia:nvidia/nemotron-9-super-vl']);
  } finally { delete process.env.NVIDIA_API_KEY; }
});

test('sem nenhum modelo que leia imagem, o aviso fala de imagem, e não de IA desconectada', async () => {
  const comImagem = [{ role: 'user', content: [{ type: 'text', text: 'oi' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AA==' } }] }];
  assert.match(semModelo(comImagem).message, /imagens.*Google.*Groq/);
  assert.match(semModelo([{ role: 'user', content: 'oi' }]).message, /ainda não está conectada/);
  await assert.rejects(completar(async () => { throw new Error('não devia chamar'); }, { cadeia: [], messages: comImagem }), /imagens/);
});
