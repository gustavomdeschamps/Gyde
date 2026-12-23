// Abre o banco do Gyde e aplica as migrações pendentes (migracoes.ts). Antes de mexer num banco que já tem dados,
// guarda uma cópia inteira dele em <dados>/copias-banco, para dar para voltar atrás se algo der errado.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { Db } from './tipos.ts';
import { consulta, erroGyde, comoErro } from './tipos.ts';
import { MIGRACOES, type Migracao } from './migracoes.ts';

const COPIAS_GUARDADAS = 5;

export const versaoDoBanco = (db: Db) => Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
const temTabelas = (db: Db) => Number((db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'").get() as { n: number }).n) > 0;

function conferirLista(migracoes: Migracao[]) {
  migracoes.forEach((m, i) => {
    if (m.versao !== i + 1) throw new Error(`Migração fora de ordem: a posição ${i + 1} tem a versão ${m.versao}.`);
  });
}

// Tabela por tabela, sem a tabela virtual da busca: um defeito no índice não estraga nenhuma mensagem (busca.ts o refaz), e
// conferi-lo relê todas as palavras (100 mil mensagens: 3 a 5 s com o servidor parado, contra 0,6 s).
export function bancoIntegro(db: Db, conferencia: 'quick_check' | 'integrity_check' = 'quick_check'): boolean {
  const tabelas = consulta<{ name: string }>(db, "SELECT name FROM sqlite_schema WHERE type = 'table' AND sql NOT LIKE 'CREATE VIRTUAL%'").all();
  return tabelas.every((t) => Object.values(db.prepare(`PRAGMA ${conferencia}("${t.name.replaceAll('"', '""')}")`).get() ?? {})[0] === 'ok');
}

export interface ResultadoMigracao { de: number; para: number; aplicadas: string[]; copia: string | null }

export function migrar(db: Db, { migracoes = MIGRACOES, copiar }: { migracoes?: Migracao[]; copiar?: (versaoAtual: number) => string | null } = {}): ResultadoMigracao {
  conferirLista(migracoes);
  const de = versaoDoBanco(db);
  const ultima = migracoes.length;
  // banco gravado por um Gyde mais novo: rodar a versão antiga em cima dele poderia estragar os dados
  if (de > ultima) {
    throw erroGyde(`O banco de dados é de uma versão mais nova do Gyde (esquema ${de}; esta versão conhece até o ${ultima}). Atualize o Gyde para abrir estes dados.`, { status: 500 });
  }
  const pendentes = migracoes.slice(de);
  if (!pendentes.length) return { de, para: de, aplicadas: [], copia: null };
  const copia = temTabelas(db) && copiar ? copiar(de) : null;
  for (const m of pendentes) {
    db.exec('BEGIN IMMEDIATE');
    try {
      m.aplicar(db);
      db.exec(`PRAGMA user_version = ${m.versao}`);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw erroGyde(`A migração ${m.versao} do banco (${m.nome}) falhou e foi desfeita: ${comoErro(e).message}`, { status: 500 });
    }
  }
  return { de, para: ultima, aplicadas: pendentes.map((m) => `${m.versao}: ${m.nome}`), copia };
}

// cópia consistente do banco inteiro (VACUUM INTO funciona com o banco aberto e em modo WAL)
export function copiarBanco(db: Db, pasta: string, versaoAtual: number) {
  mkdirSync(pasta, { recursive: true });
  const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
  let arquivo = path.join(pasta, `chat-esquema${versaoAtual}-${carimbo}.db`);
  for (let n = 2; existsSync(arquivo); n++) arquivo = path.join(pasta, `chat-esquema${versaoAtual}-${carimbo}-${n}.db`);
  db.prepare('VACUUM INTO ?').run(arquivo);
  podarCopias(pasta, /^chat-esquema\d+-(.*)\.db$/);
  return arquivo;
}

// Deixa só as mais novas entre as cópias com este nome. A idade vem da data (o grupo do padrão): pelo nome inteiro,
// "esquema10" ficaria antes de "esquema9" e a cópia recém-feita sairia no lugar da mais velha.
export function podarCopias(pasta: string, nome: RegExp): void {
  const data = (arquivo: string) => nome.exec(arquivo)?.[1] ?? '';
  const copias = readdirSync(pasta).filter((f) => nome.test(f)).sort((a, b) => (data(a) < data(b) ? -1 : 1));
  for (const velha of copias.slice(0, -COPIAS_GUARDADAS)) rmSync(path.join(pasta, velha), { force: true });
}

export function abrirBanco(arquivo: string, { pastaCopias, log = console }: { pastaCopias: string; log?: Pick<Console, 'log'> }) {
  const db = new DatabaseSync(arquivo);
  // busy_timeout: com outro processo gravando no mesmo banco (o Gyde anterior ainda fechando), espera até 5 s em vez de
  // falhar com "database is locked". Vem primeiro para valer também na troca para WAL.
  // synchronous NORMAL: não espera o disco a cada mensagem (medido: de 1,6 a 7,6 ms cai para 0,1 ms). No modo WAL o banco
  // não corrompe e o Gyde fechar de repente não perde nada; só uma queda de energia pode levar as últimas gravações.
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
  const r = migrar(db, { copiar: (v) => copiarBanco(db, pastaCopias, v) });
  if (r.aplicadas.length) {
    log.log(`  Banco atualizado do esquema ${r.de} para o ${r.para}${r.copia ? ` (cópia antes da mudança: ${r.copia})` : ''}`);
  }
  return db;
}
