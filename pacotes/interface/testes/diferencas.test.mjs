// Diferença linha por linha das mudanças da Forja.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linhasDaMudanca, contarLinhas, mudancasDoArquivo } from '../src/forja/diferencas.ts';
import { aplicar } from '../src/forja/estado.ts';

const resumo = (d) => linhasDaMudanca(d).map((l) => `${{ igual: ' ', menos: '-', mais: '+', nota: '!' }[l.tipo]}${l.texto}`);

test('linha que não mudou aparece uma vez só, sem contar', () => {
  const d = { antes: 'f() {\n  a - b\n}', depois: 'f() {\n  // soma\n  a + b\n}' };
  assert.deepEqual(resumo(d), [' f() {', '-  a - b', '+  // soma', '+  a + b', ' }']);
  assert.deepEqual(contarLinhas([d]), { mais: 2, menos: 1 });
});

test('trecho apagado não vira linha nova em branco', () => {
  assert.deepEqual(resumo({ antes: 'x\ny', depois: '' }), ['-x', '-y']);
});

test('arquivo criado: a quebra do fim não conta como linha', () => {
  assert.deepEqual(contarLinhas([{ novo: 'a\nb\n', criado: true }]), { mais: 2, menos: 0 });
});

test('trecho cortado pelo servidor avisa e fica sem contagem', () => {
  const d = { antes: 'a\n… (cortado, 12 caracteres a mais)', depois: 'b' };
  assert.deepEqual(resumo(d), ['-a', '+b', '!Trecho comprido: aqui aparece só o começo.']);
  assert.equal(contarLinhas([d]), null);
});

test('arquivo reescrito inteiro fica sem contagem (o antes não veio)', () => {
  assert.equal(contarLinhas([{ novo: 'a', criado: false }]), null);
});

test('junta as mudanças do mesmo arquivo, com ou sem "./", e ignora as que falharam', () => {
  const passo = (caminho, estado, depois) => ({ tipo: 'acao', nome: 'editar', args: { caminho }, pensamento: '', estado, diff: { antes: 'a', depois } });
  const etapas = [passo('./src/x.js', 'ok', '1'), passo('src\\x.js', 'ok', '2'), passo('src/x.js', 'falhou', '3'), passo('y.js', 'ok', '4')];
  assert.deepEqual(mudancasDoArquivo(etapas, 'src/x.js').map((d) => d.depois), ['1', '2']);
});

test('refazer a lista pelos mesmos eventos mantém as chaves (o que está aberto na tela não fecha)', () => {
  const eventos = [{ tipo: 'tarefa', texto: 'a' }, { tipo: 'desfeito', texto: 'b' }, { tipo: 'tarefa', texto: 'c' }];
  const chaves = () => { const itens = []; for (const ev of eventos) aplicar(itens, ev); return itens.map((i) => i.chave); };
  assert.deepEqual(chaves(), chaves());
  assert.equal(new Set(chaves()).size, 3);
});
