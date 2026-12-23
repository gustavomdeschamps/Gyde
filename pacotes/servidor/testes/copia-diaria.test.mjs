// Cópia automática do banco: uma por dia, inteira, só as 5 mais novas, sem encostar em nenhum outro arquivo da pasta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { abrirBanco } from '../banco.ts';
import { copiarBancoDoDia } from '../copia-diaria.ts';
import { validarBanco } from '../copia.ts';
import { apagarSeguro } from '../../../ferramentas/limpeza-segura.mjs';

async function comBanco(fazer) {
  const dados = mkdtempSync(path.join(tmpdir(), 'gyde-diaria-'));
  const arquivo = path.join(dados, 'chat.db'), pasta = path.join(dados, 'copias-banco');
  const db = abrirBanco(arquivo, { pastaCopias: pasta });
  const conversa = (id) => db.prepare("INSERT INTO conversations (id, user_id, title, created_at, updated_at) VALUES (?, 'ana', 't', 1, 1)").run(id);
  try { await fazer({ arquivo, pasta, conversa }); } finally { db.close(); apagarSeguro(dados); }
}

test('faz uma cópia inteira por dia, com o Gyde gravando ao mesmo tempo', () => comBanco(async ({ arquivo, pasta, conversa }) => {
  for (let i = 0; i < 300; i++) conversa(`c${i}`);
  const copiando = copiarBancoDoDia(arquivo, pasta, new Date(2026, 0, 5, 23, 59));
  conversa('durante');
  const feita = await copiando;
  assert.equal(path.basename(feita), 'chat-diaria-2026-01-05.db');
  assert.equal(validarBanco(feita).conversas, 300, 'o estado de quando a cópia começou');
  assert.equal(await copiarBancoDoDia(arquivo, pasta, new Date(2026, 0, 5, 8)), null, 'a de hoje já existe');
  assert.equal(path.basename(await copiarBancoDoDia(arquivo, pasta, new Date(2026, 0, 6, 0, 1))), 'chat-diaria-2026-01-06.db');
  assert.deepEqual(readdirSync(pasta), ['chat-diaria-2026-01-05.db', 'chat-diaria-2026-01-06.db'], 'sem sobra da cópia em andamento');
}));

test('guarda as 5 mais novas e não toca em mais nada da pasta', () => comBanco(async ({ arquivo, pasta }) => {
  mkdirSync(pasta, { recursive: true });
  const outros = ['chat-esquema3-2020-01-01T00-00-00-000Z.db', 'minha-copia.db', 'chat-diaria-2020-01-01.db.txt', 'chat-diaria-antiga.db'];
  for (const f of outros) writeFileSync(path.join(pasta, f), 'da pessoa');
  for (let dia = 1; dia <= 7; dia++) await copiarBancoDoDia(arquivo, pasta, new Date(2026, 0, dia));
  assert.deepEqual(readdirSync(pasta).sort(), [...outros, ...[3, 4, 5, 6, 7].map((d) => `chat-diaria-2026-01-0${d}.db`)].sort());
}));

test('cópia interrompida no meio (o Gyde fechou): a próxima recomeça e fica boa', () => comBanco(async ({ arquivo, pasta, conversa }) => {
  conversa('c1');
  mkdirSync(pasta, { recursive: true });
  writeFileSync(path.join(pasta, 'chat-diaria-parcial.db'), 'metade de um banco');
  assert.equal(validarBanco(await copiarBancoDoDia(arquivo, pasta)).conversas, 1);
  assert.equal(readdirSync(pasta).length, 1);
}));

test('se a cópia falha, as que já existiam continuam lá', () => comBanco(async ({ pasta }) => {
  mkdirSync(pasta, { recursive: true });
  for (let dia = 1; dia <= 5; dia++) writeFileSync(path.join(pasta, `chat-diaria-2026-01-0${dia}.db`), 'boa');
  const ruim = path.join(path.dirname(pasta), 'ruim.db');
  writeFileSync(ruim, 'isto não é um banco');
  await assert.rejects(copiarBancoDoDia(ruim, pasta, new Date(2026, 0, 6)));
  assert.equal(readdirSync(pasta).filter((f) => /-0\d\.db$/.test(f)).length, 5);
}));
