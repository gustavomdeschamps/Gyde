// Busca nas conversas: acha com e sem acento, em pedaço de palavra e com símbolos, nunca perde o que a busca antiga
// (LIKE no texto inteiro) achava, nunca dá erro com o que a pessoa digita, e o índice acompanha as mensagens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import path from 'node:path';
import { migrar, copiarBanco } from '../banco.ts';
import { MIGRACOES } from '../migracoes.ts';
import { criarBusca } from '../busca.ts';
import { subirServidorDeTeste } from './subir-servidor.mjs';
import { apagarSeguro } from '../../../ferramentas/limpeza-segura.mjs';

function banco(migracoes = MIGRACOES, opcoes = {}) {
  const db = new DatabaseSync(':memory:', opcoes);
  db.exec('PRAGMA foreign_keys = ON');
  migrar(db, { migracoes });
  return db;
}
let relogio = 1;
function conversa(db, id, mensagens, { user = 'ana', titulo = 'Conversa', fixada = 0 } = {}) {
  const t = (relogio += 1000);
  db.prepare('INSERT INTO conversations (id, user_id, title, pinned, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, user, titulo, fixada, t, t);
  mensagens.forEach((texto, i) => db.prepare("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'user', ?, ?)").run(`${id}-${i}`, id, texto, t + i));
}
async function pronta(db) { const b = criarBusca(db); await b.completarIndice(); return b; }
const ids = (lista) => lista.map((c) => c.id).sort();
const diferenca = (db) => ({ ...db.prepare(`SELECT
  (SELECT COUNT(*) FROM (SELECT rowid FROM messages EXCEPT SELECT rowid FROM busca_mensagens)) AS faltam,
  (SELECT COUNT(*) FROM (SELECT rowid FROM busca_mensagens EXCEPT SELECT rowid FROM messages)) AS sobram`).get() });
const EM_DIA = { faltam: 0, sobram: 0 };

// a consulta que o Gyde usava até a 2.12
function buscaAntiga(db, user, termo) {
  const padrao = `%${termo.replace(/[\\%_]/g, '\\$&')}%`;
  return db.prepare(`SELECT DISTINCT c.id, c.title, c.model, c.pinned, c.updated_at FROM conversations c LEFT JOIN messages m ON m.conversation_id = c.id
    WHERE c.user_id = ? AND (c.title LIKE ? ESCAPE '\\' OR m.content LIKE ? ESCAPE '\\') ORDER BY c.pinned DESC, c.updated_at DESC LIMIT 200`).all(user, padrao, padrao);
}
const TEXTOS = ['O que é uma função? Funções têm nome, parâmetros e `return`.', 'const funcao = (x) => { return x ** 2; }; // 100% _privado_', 'Ponteiro em C++: int *p = &a[0]; p->nome; "aspas" e \'apóstrofo\'',
  'C# e F# rodam no .NET\n\tlinha com tab\r\ne barra \\n escapada', 'Texto do Mac: função, São João'.normalize('NFD'), 'हिन्दी में प्रोग्रामिंग सीखें', 'Αθήνα και ΟΔΟΣ', 'Ёжик и чай с йогуртом',
  'Tiếng Việt: ấm áp', 'Tiếng Việt: ấm áp'.normalize('NFD'), 'oi \u{2764}\u{fe0f} tudo bem? \u{1f469}\u{200d}\u{1f4bb} programando \u{1f1e7}\u{1f1f7}', 'İstanbul, straße, ﬁm, K (kelvin), ſim', 'SELECT * FROM t WHERE a LIKE \'%x\\_%\' ESCAPE \'\\\';',
  'NEAR(a b) AND OR NOT ^abc col:abc -abc (abc) {abc} "abc" abc*', '한국어 텍스트', '한국어 텍스트'.normalize('NFD'), '日本語のテキスト', 'aaa aaaa aaaaa'];

test('acha com ou sem acento, em maiúsculas, em pedaço de palavra, com símbolos e com uma letra só', async () => {
  const db = banco();
  conversa(db, 'funcao', ['O que é uma função?']);
  conversa(db, 'mac', ['Colado do Mac: função'.normalize('NFD')]);
  conversa(db, 'cpp', ['ponteiro em C++ e x => { y }, desconto de 10%']);
  conversa(db, 'titulo', ['nada'], { titulo: 'Órion, a constelação' });
  conversa(db, 'da-bia', ['função em C++'], { user: 'bia' });
  const busca = await pronta(db);
  const casos = { 'função': ['funcao', 'mac'], funcao: ['funcao', 'mac'], 'FUNÇÃO': ['funcao', 'mac'], 'nçao': ['funcao', 'mac'], onteir: ['cpp'], 'C++': ['cpp'], '=> {': ['cpp'], '10%': ['cpp'], '%': ['cpp'],
    '+': ['cpp'], orion: ['titulo'], 'ção': ['funcao', 'mac', 'titulo'], xilofone: [] };
  for (const [termo, esperado] of Object.entries(casos)) assert.deepEqual(ids(busca.procurar('ana', termo)), esperado, termo);
  assert.deepEqual(ids(busca.procurar('bia', 'função')), ['da-bia'], 'cada conta só vê as próprias conversas');
});

test('nada que a busca antiga achava some, com qualquer pedaço de qualquer texto', async () => {
  const db = banco();
  TEXTOS.forEach((t, i) => conversa(db, `c${i}`, [t, `${t} ${TEXTOS[(i * 7 + 3) % TEXTOS.length]}`], { titulo: TEXTOS[(i * 5 + 1) % TEXTOS.length].slice(0, 30) }));
  const busca = await pronta(db);
  let semente = 42;
  const sorteio = (n) => (semente = (semente * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < 1500; i++) {
    const texto = TEXTOS[sorteio(TEXTOS.length)], de = sorteio(texto.length);
    const termo = texto.slice(de, de + 1 + sorteio(14)).trim();
    if (!termo) continue;
    const agora = new Set(busca.procurar('ana', termo).map((c) => c.id));
    const perdidas = buscaAntiga(db, 'ana', termo).filter((c) => !agora.has(c.id));
    assert.deepEqual(perdidas, [], `sumiu com o termo ${JSON.stringify(termo)}`);
  }
});

test('com a lista cheia, quem tem o termo escrito exatamente assim continua aparecendo, na ordem da tela', async () => {
  const db = banco();
  for (let i = 0; i < 5; i++) conversa(db, `codigo${i}`, ['const funcao = 1;']);
  for (let i = 0; i < 230; i++) conversa(db, `texto${i}`, ['uma função'], { fixada: i === 3 ? 1 : 0 });
  const achadas = (await pronta(db)).procurar('ana', 'funcao');
  assert.equal(achadas.length, 200);
  assert.equal(achadas.filter((c) => c.id.startsWith('codigo')).length, 5);
  assert.equal(achadas[0].id, 'texto3', 'fixada primeiro');
  assert.deepEqual(achadas.slice(1).map((c) => c.updated_at), achadas.slice(1).map((c) => c.updated_at).sort((a, b) => b - a), 'depois, das mais recentes para as mais antigas');
});

test('o que a pessoa digita nunca vira comando da busca nem dá erro', async () => {
  const db = banco();
  TEXTOS.forEach((t, i) => conversa(db, `c${i}`, [t]));
  const busca = await pronta(db);
  const estranhos = ['"', '""', '"""', '\'', '*', 'abc*', '^abc', 'col:abc', '-abc', '(abc', 'abc)', 'NEAR(a b)', 'AND', 'a AND b', 'OR NOT', '{abc}', 'abc OR', '\\', '\\\\\\', '%%%', '___', '[a-z]+', '(?<x>a', '$1', "'; DROP TABLE messages; --",
    'abc\0def', '\0\0\0', '\ud83d', 'a\ud83db', '\u{1f469}\u{200d}\u{1f4bb}', '\u{2764}\u{fe0f} t', '   abc   ', 'á'.repeat(500), 'x'.repeat(5000), 'a-b', 'a/b|c'];
  for (const termo of estranhos) {
    const agora = new Set(busca.procurar('ana', termo).map((c) => c.id));
    assert.deepEqual(buscaAntiga(db, 'ana', termo).filter((c) => !agora.has(c.id)), [], JSON.stringify(termo.slice(0, 40)));
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM messages').get().n, TEXTOS.length);
});

test('o índice acompanha as mensagens: nova, mudada, apagada e conversa inteira apagada', async () => {
  const db = banco();
  conversa(db, 'c1', ['primeira', 'sobre abacaxi']);
  conversa(db, 'c2', ['sobre abacaxi também']);
  const busca = await pronta(db);
  db.exec("DELETE FROM messages WHERE id = 'c1-1'");
  assert.deepEqual(ids(busca.procurar('ana', 'abacaxi')), ['c2']);
  // como ao refazer a última resposta: a mensagem nova pode ficar com o número da apagada
  db.exec("DELETE FROM messages WHERE id = 'c2-0'; INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES ('nova', 'c2', 'user', 'sobre maracujá', 9)");
  assert.deepEqual(ids(busca.procurar('ana', 'abacaxi')), []);
  assert.deepEqual(ids(busca.procurar('ana', 'maracuja')), ['c2']);
  db.exec("UPDATE messages SET content = 'sobre jabuticaba' WHERE id = 'nova'");
  assert.deepEqual([ids(busca.procurar('ana', 'maracuja')), ids(busca.procurar('ana', 'jabuticaba'))], [[], ['c2']]);
  assert.deepEqual(diferenca(db), EM_DIA);
  db.exec("DELETE FROM conversations WHERE id = 'c2'");
  assert.deepEqual(ids(busca.procurar('ana', 'jabuticaba')), []);
  assert.deepEqual(diferenca(db), EM_DIA);
});

test('banco da versão anterior: a busca funciona desde a abertura e, com o índice pronto, também sem acento', async () => {
  const db = banco(MIGRACOES.slice(0, 7));
  for (let i = 0; i < 130; i++) conversa(db, `c${i}`, [`mensagem ${i} sobre função`, 'outra']);
  migrar(db);
  const busca = criarBusca(db);
  assert.equal(busca.procurar('ana', 'mensagem 12 ').length, 1, 'antes do índice');
  const preparo = busca.completarIndice();
  // a pessoa usa o Gyde no meio do preparo: refaz a última resposta (o número da linha se repete) e apaga uma conversa
  assert.ok(diferenca(db).faltam > 0, 'o preparo é em partes, sem travar o servidor');
  db.exec("DELETE FROM messages WHERE id = 'c129-1'; INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES ('refeita', 'c129', 'assistant', 'resposta refeita', 9); DELETE FROM conversations WHERE id = 'c100'");
  assert.equal(busca.procurar('ana', 'refeita').length, 1, 'durante o preparo');
  await preparo;
  assert.deepEqual(diferenca(db), EM_DIA);
  assert.equal(busca.procurar('ana', 'funcao').length, 129);
  assert.deepEqual(ids(busca.procurar('ana', 'refeita')), ['c129']);
});

test('preparo interrompido (o Gyde fechou no meio) continua de onde parou na abertura seguinte', async () => {
  const db = banco(MIGRACOES.slice(0, 7));
  for (let i = 0; i < 20; i++) conversa(db, `c${i}`, [`função número ${i}`]);
  migrar(db);
  db.exec('INSERT INTO busca_mensagens(rowid, content) SELECT rowid, content FROM messages WHERE rowid % 3 = 0; DELETE FROM busca_pendentes WHERE id % 3 = 0');
  const busca = await pronta(db);
  assert.deepEqual(diferenca(db), EM_DIA);
  assert.equal(busca.procurar('ana', 'funcao').length, 20);
});

// O índice aponta as mensagens pelo rowid. A documentação do SQLite não promete que o VACUUM (usado nas cópias) mantém o
// rowid de tabelas com chave de texto: se um dia deixar de manter, este teste avisa.
test('na cópia do banco, a busca continua apontando para as mensagens certas', async () => {
  const pasta = mkdtempSync(path.join(tmpdir(), 'gyde-busca-'));
  const db = banco();
  let copia;
  try {
    for (let i = 0; i < 40; i++) conversa(db, `c${i}`, [`assunto${String(i).padStart(3, '0')} função`]);
    db.exec("DELETE FROM conversations WHERE CAST(substr(id, 2) AS INTEGER) % 4 = 1");
    copia = new DatabaseSync(copiarBanco(db, pasta, MIGRACOES.length));
    const busca = await pronta(copia);
    assert.deepEqual(diferenca(copia), EM_DIA);
    for (const i of [0, 7, 22, 39]) assert.deepEqual(ids(busca.procurar('ana', `ASSUNTO${String(i).padStart(3, '0')} funcao`)), [`c${i}`]);
  } finally { copia?.close(); db.close(); apagarSeguro(pasta); }
});

// O índice nunca entra no caminho da gravação: os gatilhos só anotam a mensagem numa tabela comum.
const DANOS = {
  'sem o registro principal': 'DELETE FROM busca_mensagens_data WHERE id = 10',
  'registro principal com lixo': "UPDATE busca_mensagens_data SET block = x'ffff' WHERE id = 10",
  'todos os blocos com lixo': "UPDATE busca_mensagens_data SET block = x'00'",
  'páginas com lixo': "UPDATE busca_mensagens_data SET block = x'0000' WHERE id > 1000",
  'sem uma das tabelas internas (nem dá para refazer)': 'DROP TABLE busca_mensagens_data',
  'sem a configuração (o índice nem abre)': 'DROP TABLE busca_mensagens_config',
  'configuração com lixo (o índice nem abre)': "UPDATE busca_mensagens_config SET v = 99 WHERE k = 'version'",
};
for (const [dano, sql] of Object.entries(DANOS)) {
  test(`índice estragado (${dano}): gravar, mudar e apagar mensagem continuam funcionando, e a busca também`, async () => {
    const pasta = mkdtempSync(path.join(tmpdir(), 'gyde-busca-'));
    const arquivo = path.join(pasta, 'chat.db');
    let db = new DatabaseSync(arquivo, { defensive: false });
    try {
      migrar(db);
      conversa(db, 'c1', ['uma função', 'outra']);
      await pronta(db);
      db.exec(sql);
      db.close();
      db = new DatabaseSync(arquivo); // como ao abrir o Gyde de novo: nada do índice bom fica na memória
      db.exec('PRAGMA foreign_keys = ON');
      const busca = criarBusca(db);
      conversa(db, 'c2', ['função nova', 'fica']);
      db.exec("UPDATE messages SET content = 'função mudada' WHERE id = 'c1-1'; DELETE FROM messages WHERE id = 'c1-0'");
      assert.deepEqual(db.prepare('SELECT content FROM messages ORDER BY id').all().map((m) => m.content), ['função mudada', 'função nova', 'fica']);
      assert.deepEqual(ids(busca.procurar('ana', 'função')), ['c1', 'c2'], 'na hora');
      await busca.completarIndice();
      assert.deepEqual(ids(busca.procurar('ana', 'função')), ['c1', 'c2'], 'depois de refazer');
      if (!sql.includes('DROP') && !sql.includes('_config')) assert.deepEqual([ids(busca.procurar('ana', 'funcao')), diferenca(db)], [['c1', 'c2'], EM_DIA], 'índice refeito');
      db.exec("DELETE FROM conversations WHERE id = 'c1'");
      assert.deepEqual(ids(busca.procurar('ana', 'função')), ['c2']);
    } finally { db.close(); apagarSeguro(pasta); }
  });
}

test('pela API: a lista filtra pelo que foi digitado e, sem nada digitado, vem inteira', async () => {
  const dados = mkdtempSync(path.join(tmpdir(), 'gyde-busca-'));
  const { proc, base } = await subirServidorDeTeste({ DATA_DIR: dados, GYDE_ENV_FILE: path.join(dados, '.env'), GYDE_MODE: '' });
  try {
    let cookie = '';
    const pedir = (metodo, rota, corpo) => fetch(base + rota, { method: metodo, headers: { 'Content-Type': 'application/json', 'x-gyde': '1', Cookie: cookie }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
    cookie = (await pedir('POST', '/api/auth/register', { name: 'Ana', email: 'ana@t.test', password: 'senha12345' })).headers.get('set-cookie').split(';')[0];
    for (const title of ['Função afim', 'Receita de bolo']) {
      const { id } = await (await pedir('POST', '/api/conversations', {})).json();
      assert.equal((await pedir('PATCH', `/api/conversations/${id}`, { title })).status, 200);
    }
    const titulos = async (q) => (await (await pedir('GET', `/api/conversations?q=${encodeURIComponent(q)}`)).json()).conversations.map((c) => c.title);
    assert.deepEqual(await titulos('funcao'), ['Função afim']);
    assert.deepEqual(await titulos('  '), ['Receita de bolo', 'Função afim']);
  } finally { const saiu = once(proc, 'exit'); proc.kill(); await saiu; apagarSeguro(dados); }
});
