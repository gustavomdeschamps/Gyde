// Migrações do banco: banco novo, banco de antes das migrações (com dados), repetir, versão mais nova, falha e cópia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import path from 'node:path';
import { migrar, versaoDoBanco, copiarBanco, abrirBanco } from '../banco.ts';
import { MIGRACOES } from '../migracoes.ts';
import { apagarSeguro } from '../../../ferramentas/limpeza-segura.mjs';

const tabelas = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);
const colunas = (db, t) => db.prepare(`SELECT name FROM pragma_table_info('${t}')`).all().map((r) => r.name);
const ESPERADAS = ['activity_days', 'agente_desfazer', 'agente_eventos', 'agente_sessoes', 'api_tokens', 'busca_mensagens', 'busca_mensagens_config',
  'busca_mensagens_data', 'busca_mensagens_docsize', 'busca_mensagens_idx', 'busca_pendentes', 'certificados', 'comparacoes', 'conversations', 'custom_skills', 'daily_challenge',
  'email_codes', 'friends', 'ia_decisoes', 'ia_modelos', 'memories', 'messages', 'review_queue', 'sessions', 'settings', 'skill_loja', 'skill_progress', 'tentativas', 'turma_membros', 'turma_tarefas',
  'turmas', 'user_skills', 'users', 'uso_registros', 'votos_resposta', 'xp_events'];

test('banco novo: cria todas as tabelas e marca a última versão', () => {
  const db = new DatabaseSync(':memory:');
  const r = migrar(db);
  assert.equal(r.de, 0);
  assert.equal(r.para, MIGRACOES.length);
  assert.equal(versaoDoBanco(db), MIGRACOES.length);
  assert.deepEqual(tabelas(db), ESPERADAS);
  assert.ok(colunas(db, 'conversations').includes('user_id'));
  assert.ok(colunas(db, 'skill_progress').includes('fails'));
  assert.equal(r.copia, null, 'banco vazio não precisa de cópia');
});

test('banco de antes das migrações: atualiza sem perder dados e acrescenta as colunas que faltavam', () => {
  const db = new DatabaseSync(':memory:');
  // como o Gyde antigo deixava o banco: tabelas sem user_id/fails, nome antigo do modelo e user_version 0
  db.exec(`
    CREATE TABLE conversations (id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT 'Nova conversa', model TEXT NOT NULL DEFAULT 'auto', pinned INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, role TEXT NOT NULL, content TEXT NOT NULL, attachments TEXT NOT NULL DEFAULT '[]', model TEXT, created_at INTEGER NOT NULL);
    CREATE TABLE skill_progress (user_id TEXT NOT NULL, exercise_id TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, code TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL, PRIMARY KEY (user_id, exercise_id));
    INSERT INTO conversations VALUES ('c1', 'Minha conversa', 'bugo-1', 1, 10, 20);
    INSERT INTO messages VALUES ('m1', 'c1', 'user', 'oi', '[]', NULL, 11), ('m2', 'c1', 'assistant', 'olá', '[]', 'bugo-1', 12);
    INSERT INTO skill_progress VALUES ('u1', 'py-ola', 1, 'print(1)', 30);
  `);
  let copiou = null;
  const r = migrar(db, { copiar: (v) => { copiou = v; return 'copia-de-teste'; } });
  assert.equal(copiou, 0, 'banco com dados ganha cópia antes de mudar');
  assert.equal(r.copia, 'copia-de-teste');
  assert.deepEqual(tabelas(db), ESPERADAS);
  const c = db.prepare('SELECT * FROM conversations').get();
  assert.equal(c.title, 'Minha conversa');
  assert.equal(c.model, 'gyde-1', 'nome antigo do modelo atualizado');
  assert.equal(c.user_id, null, 'coluna nova entra vazia');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM messages').get().n, 2);
  assert.equal(db.prepare("SELECT model FROM messages WHERE id = 'm2'").get().model, 'gyde-1');
  const p = db.prepare('SELECT * FROM skill_progress').get();
  assert.equal(p.code, 'print(1)');
  assert.equal(p.fails, 0, 'coluna nova com o valor padrão');
});

const DADOS_ANTIGOS = `
  INSERT INTO conversations (id, title, created_at, updated_at) VALUES ('sem-dono', 'De antes do login', 1, 1), ('c1', 'Laços', 2, 2);
  INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES ('m1', 'c1', 'user', 'o que é uma função?', 3), ('m2', 'c1', 'assistant', 'um bloco com nome', 4);
  INSERT INTO agente_sessoes VALUES ('s1', 'u1', 'C:/a', 'a', 1, 1), ('s2', 'u1', 'C:/b', 'b', 1, 1);
  INSERT INTO agente_eventos (sessao_id, tipo, dados, created_at) VALUES ('s1', 'pedido', '{}', 1), ('s2', 'pedido', '{}', 1);
  INSERT INTO agente_desfazer (id, sessao_id, dados, created_at) VALUES ('d1', 's1', '[]', 1), ('d2', 's2', '[]', 1), ('sobra', 'sessao-ja-apagada', '[]', 1);`;
const esquema = (db) => db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY type, name').all().map((r) => ({ ...r }));
const ids = (db, tabela) => db.prepare(`SELECT id FROM ${tabela} ORDER BY id`).all().map((r) => r.id);

test('de cada versão antiga até a atual: fica igual a um banco novo e nenhuma conversa se perde', () => {
  const novo = new DatabaseSync(':memory:');
  migrar(novo);
  for (let v = 1; v < MIGRACOES.length; v++) {
    const db = new DatabaseSync(':memory:');
    migrar(db, { migracoes: MIGRACOES.slice(0, v) });
    db.exec(DADOS_ANTIGOS);
    migrar(db);
    assert.deepEqual(esquema(db), esquema(novo), `partindo do esquema ${v}`);
    assert.deepEqual(ids(db, 'conversations'), ['c1', 'sem-dono'], `partindo do esquema ${v}`);
    assert.deepEqual(ids(db, 'messages'), ['m1', 'm2'], `partindo do esquema ${v}`);
    assert.deepEqual(ids(db, 'agente_sessoes'), ['s1', 's2'], `partindo do esquema ${v}`);
  }
});

test('conversa da Forja apagada leva junto os eventos e as cópias do Desfazer; as cópias que sobraram de antes saem na atualização', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  migrar(db, { migracoes: MIGRACOES.slice(0, 6) });
  db.exec(DADOS_ANTIGOS);
  migrar(db);
  assert.deepEqual(ids(db, 'agente_desfazer'), ['d1', 'd2'], 'só sai a cópia da conversa que já não existe');
  db.exec("DELETE FROM agente_sessoes WHERE id = 's1'");
  assert.deepEqual(ids(db, 'agente_desfazer'), ['d2']);
  assert.deepEqual(db.prepare('SELECT DISTINCT sessao_id AS s FROM agente_eventos').all().map((r) => r.s), ['s2']);
});

test('as consultas de todo dia acham as linhas pelo índice, sem ler a tabela inteira nem ordenar à parte', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  migrar(db);
  const plano = (sql) => db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((r) => r.detail).join(' > ');
  for (const sql of [
    'SELECT id, title, model, pinned, updated_at FROM conversations WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC LIMIT 500',
    'UPDATE conversations SET user_id = ? WHERE user_id IS NULL',
    'SELECT id, pasta, titulo, updated_at FROM agente_sessoes WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50',
    'DELETE FROM agente_sessoes WHERE id = ? AND user_id = ?',
    'SELECT tipo, dados, created_at FROM agente_eventos WHERE sessao_id = ? ORDER BY id',
    'SELECT id, dados FROM agente_desfazer WHERE sessao_id = ? AND desfeito = 0 ORDER BY created_at DESC LIMIT 1',
    'DELETE FROM sessions WHERE user_id = ?',
    'SELECT COUNT(*) AS n FROM api_tokens WHERE user_id = ?',
  ]) assert.doesNotMatch(plano(sql), /SCAN|TEMP B-TREE/, sql);
  // saber se há o que desfazer não pode ler as cópias (arquivos inteiros do projeto)
  assert.match(plano('SELECT COUNT(*) AS n FROM agente_desfazer WHERE sessao_id = ? AND desfeito = 0'), /COVERING INDEX/);
});

test('rodar de novo não faz nada', () => {
  const db = new DatabaseSync(':memory:');
  migrar(db);
  let copiou = false;
  const r = migrar(db, { copiar: () => { copiou = true; return 'x'; } });
  assert.deepEqual(r.aplicadas, []);
  assert.equal(copiou, false);
});

test('banco de um Gyde mais novo: recusa abrir em vez de estragar', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`PRAGMA user_version = ${MIGRACOES.length + 1}`);
  assert.throws(() => migrar(db), /versão mais nova do Gyde/);
});

test('migração que falha é desfeita inteira e a versão não muda', () => {
  const db = new DatabaseSync(':memory:');
  migrar(db);
  const quebrada = [...MIGRACOES, { versao: MIGRACOES.length + 1, nome: 'teste que quebra', aplicar: (d) => { d.exec('CREATE TABLE meio_feita (x INTEGER)'); d.exec('SELECT * FROM tabela_que_nao_existe'); } }];
  assert.throws(() => migrar(db, { migracoes: quebrada }), /teste que quebra.*desfeita/);
  assert.equal(versaoDoBanco(db), MIGRACOES.length);
  assert.ok(!tabelas(db).includes('meio_feita'), 'nada da migração quebrada fica no banco');
});

test('lista de migrações fora de ordem é recusada', () => {
  const db = new DatabaseSync(':memory:');
  assert.throws(() => migrar(db, { migracoes: [{ versao: 2, nome: 'pulou a 1', aplicar() {} }] }), /fora de ordem/);
});

test('banco ocupado por outro processo: espera a vez em vez de falhar, e grava sem esperar o disco a cada mensagem', async () => {
  const pasta = mkdtempSync(path.join(tmpdir(), 'gyde-mig-'));
  const arquivo = path.join(pasta, 'chat.db');
  const db = abrirBanco(arquivo, { pastaCopias: path.join(pasta, 'copias'), log: { log() {} } });
  // a outra conexão segura a gravação por 400 ms (como o Gyde anterior ainda fechando)
  const outro = new Worker(`const { parentPort, workerData } = require('node:worker_threads'); const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(workerData); db.exec('BEGIN IMMEDIATE'); parentPort.postMessage('ocupado');
    setTimeout(() => { db.exec('COMMIT'); db.close(); }, 400);`, { eval: true, workerData: arquivo });
  try {
    await once(outro, 'message');
    db.exec("INSERT INTO settings VALUES ('a', 'b')");
    assert.equal(db.prepare("SELECT value FROM settings WHERE key = 'a'").get().value, 'b');
    assert.equal(db.prepare('PRAGMA synchronous').get().synchronous, 1, 'NORMAL');
  } finally { await once(outro, 'exit'); db.close(); apagarSeguro(pasta); }
});

test('arquivo de verdade: abrir migra, cópia é um banco válido e só as 5 últimas ficam', () => {
  const pasta = mkdtempSync(path.join(tmpdir(), 'gyde-mig-'));
  let db;
  try {
    const arquivo = path.join(pasta, 'chat.db');
    const velho = new DatabaseSync(arquivo);
    velho.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL); INSERT INTO settings VALUES ('a', 'b');");
    velho.close();
    const copias = path.join(pasta, 'copias');
    db = abrirBanco(arquivo, { pastaCopias: copias, log: { log() {} } });
    assert.equal(versaoDoBanco(db), MIGRACOES.length);
    const [copia] = readdirSync(copias);
    const antes = new DatabaseSync(path.join(copias, copia), { readOnly: true });
    assert.equal(antes.prepare('SELECT value FROM settings').get().value, 'b');
    assert.equal(versaoDoBanco(antes), 0, 'a cópia é do banco como estava antes');
    antes.close();
    for (let i = 0; i < 7; i++) copiarBanco(db, copias, i);
    assert.equal(readdirSync(copias).length, 5);
    // as que ficam são as mais novas, também quando o número do esquema passa de um para dois algarismos
    const feitas = [7, 8, 9, 10, 11, 12].map((v) => path.basename(copiarBanco(db, copias, v)));
    assert.deepEqual(readdirSync(copias).sort(), feitas.slice(-5).sort());
  } finally { db?.close(); apagarSeguro(pasta); }
});
