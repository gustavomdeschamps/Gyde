// Variante "#direto": o mesmo modelo, respondendo sem raciocinar antes. Para o catálogo ela é medida à parte (é bem mais
// rápida e acerta menos em código), mas para a pessoa, para os limites e para a revisão continua sendo o mesmo modelo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrar } from '../banco.ts';
import { adaptadorFreeLLMAPI, adaptadorOpenAI, semVariante } from '../ia/adaptadores.ts';
import { criarCatalogo, mesmoModeloReal } from '../ia/catalogo.ts';
import { criarConexoes } from '../ia/conexoes.ts';
import { criarDesempenho } from '../ia/desempenho.ts';
import { completar } from '../motor.ts';
import { juntarRodadas } from '../../../ferramentas/gerar-medicoes.mjs';

const med = (acertos, respondidas, ms, semResposta = 0) => ({ acertos, respondidas, semResposta, ms });
const MEDICOES = {
  em: '2026-12-22T00:00:00.000Z',
  modelos: {
    'nvidia:a/ultra': { via: ['nvidia/a/ultra'], categorias: { conversa: med(4, 4, 9000), codigo: med(8, 8, 9000) } },
    'nvidia:a/ultra#direto': { via: ['nvidia/a/ultra'], categorias: { conversa: med(4, 4, 900), codigo: med(3, 8, 900) } },
    'nvidia:a/outro': { via: ['nvidia/a/outro'], categorias: { conversa: med(3, 4, 2000), codigo: med(5, 8, 2000) } },
  },
};
const extras = [{ id: 'nvidia', url: 'http://x', chaveEnv: 'NVIDIA_API_KEY', modelos: Object.keys(MEDICOES.modelos).map((id) => ({ id: id.slice(7) })) }];
const bancoNovo = () => { const db = new DatabaseSync(':memory:'); migrar(db); return db; };
const catalogo = (desempenho) => criarCatalogo({ router: async () => { throw new Error('sem rede'); }, medicoes: MEDICOES, extras, apenas: ['nvidia'], ...(desempenho ? { desempenho } : {}) });

test('o pedido sai com o nome de verdade e o raciocínio desligado; sem a variante, nada muda', () => {
  const online = adaptadorFreeLLMAPI({ url: 'http://x', chave: () => 'k' });
  const nvidia = adaptadorOpenAI({ id: 'nvidia', url: 'http://x', chaveEnv: 'NVIDIA_API_KEY' });
  assert.deepEqual(online.corpo({ model: 'ultra#direto', messages: [] }), { model: 'ultra', messages: [], reasoning_effort: 'none' });
  assert.deepEqual(nvidia.corpo({ model: 'nvidia:a/ultra#direto', messages: [] }), { model: 'a/ultra', messages: [], reasoning_effort: 'none' });
  assert.deepEqual(nvidia.corpo({ model: 'nvidia:a/ultra', messages: [] }), { model: 'a/ultra', messages: [] });
  assert.equal(semVariante('nvidia:a/ultra#direto'), 'nvidia:a/ultra');
});

test('a fila usa a variante rápida onde ela acerta igual, e a que raciocina onde isso faz diferença', () => {
  const c = catalogo();
  assert.deepEqual(c.cadeia(['conversa']), ['nvidia:a/ultra#direto', 'nvidia:a/outro']);
  assert.deepEqual(c.cadeia(['codigo']), ['nvidia:a/ultra', 'nvidia:a/outro'], 'nunca as duas versões do mesmo modelo na mesma fila');
});

test('para limites, revisão e botão de desligar, as duas são o mesmo modelo', () => {
  const desempenho = criarDesempenho(bancoNovo());
  const c = catalogo(desempenho);
  assert.ok(mesmoModeloReal('nvidia:a/ultra#direto', 'ultra'));
  assert.deepEqual(c.cadeia(['conversa'], { excluir: ['nvidia:a/ultra'] }), ['nvidia:a/outro'], 'não revisa a si mesmo');
  assert.deepEqual(c.cadeia(['conversa'], { desligados: ['nvidia:a/ultra'] }), ['nvidia:a/outro']);
  desempenho.observar({ modelo: 'nvidia:a/ultra#direto', ok: false, tipo: 'limite', ms: 50, tamanho: 10 });
  assert.equal(desempenho.disponivel('nvidia:a/ultra'), false, 'o limite é da conta: a outra versão também descansa');
  assert.deepEqual(c.cadeia(['codigo']), ['nvidia:a/outro']);
});

test('a tela mostra o modelo uma vez só, com o que foi medido nas duas versões', () => {
  const desempenho = criarDesempenho(bancoNovo());
  desempenho.observar({ modelo: 'nvidia:a/ultra', ok: true, ms: 3000, tamanho: 10 });
  desempenho.observar({ modelo: 'nvidia:a/ultra#direto', ok: true, ms: 1000, tamanho: 10 });
  const perfis = catalogo(desempenho).perfis();
  assert.deepEqual(perfis.map((p) => p.id), ['nvidia:a/ultra', 'nvidia:a/outro']);
  const [ultra] = perfis;
  assert.deepEqual([ultra.acertos, ultra.respondidas], [19, 24]);
  assert.deepEqual(ultra.categorias.codigo, { acertos: 11, respondidas: 16 });
  assert.deepEqual([ultra.observado.chamadas, ultra.observado.ms], [2, 2000]);
});

test('Conectar IA: a variante segue a lista ao vivo do modelo, e o teste da chave pede o nome de verdade', async () => {
  const pedidos = [];
  const buscar = async (url, init) => {
    if (String(url).endsWith('/models')) return Response.json({ data: [{ id: 'a/ultra' }] });
    pedidos.push(JSON.parse(init.body).model);
    return Response.json({ choices: [] });
  };
  const antes = process.env.NVIDIA_API_KEY;
  process.env.NVIDIA_API_KEY = 'nvapi-falsa';
  try {
    const conexoes = criarConexoes({ medicoes: MEDICOES, buscar });
    await conexoes.atualizar();
    assert.deepEqual(conexoes.extras().find((p) => p.id === 'nvidia').modelos.map((m) => m.id), ['a/ultra', 'a/ultra#direto'], 'a/outro saiu da lista do provedor');
    const { PROVEDORES_GRATIS } = await import('../ia/provedores-gratis.ts');
    const r = await conexoes.testar(PROVEDORES_GRATIS.find((p) => p.id === 'nvidia'), `nvapi-${'x'.repeat(30)}`);
    assert.ok(r.ok);
    assert.deepEqual(pedidos, ['a/ultra']);
  } finally { if (antes === undefined) delete process.env.NVIDIA_API_KEY; else process.env.NVIDIA_API_KEY = antes; }
});

test('o nome da variante não aparece como modelo da resposta', async () => {
  const router = async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'oi' } }] });
  assert.equal((await completar(router, { cadeia: ['nvidia:a/ultra#direto'], messages: [] })).modelo, 'nvidia:a/ultra');
});

test('medições: a variante medida direto vale para o nome do FreeLLMAPI que vai pela mesma rota', () => {
  const r = (modelo, extra) => ({ modelo, tarefa: 't', categoria: 'conversa', ok: true, via: null, ms: 100, erro: false, ...extra });
  const { modelos } = juntarRodadas([{ em: '2026-12-22T10:00:00.000Z', resultados: [
    r('nvidia:a/ultra'), r('nvidia:a/ultra#direto', { ms: 10 }), r('ultra', { via: 'nvidia/a/ultra', categoria: 'sql' }),
  ] }]);
  assert.equal(modelos['ultra#direto'].categorias.conversa.ms, 10);
  assert.equal(modelos.ultra.categorias.conversa.ms, 100);
  assert.deepEqual(modelos['ultra#direto'].via, ['nvidia/a/ultra']);
  assert.equal(modelos['ultra#direto#direto'], undefined);
  assert.deepEqual(Object.keys(modelos).sort(), ['nvidia:a/ultra', 'nvidia:a/ultra#direto', 'ultra', 'ultra#direto']);
});
