// Cópia automática do banco: uma por dia em <dados>/copias-banco, só as 5 mais novas. Roda com o Gyde já aberto e em
// segundo plano. As cópias feitas antes de uma atualização (banco.ts) são outras e têm o próprio limite.
import { backup, DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, renameSync, rmSync, statfsSync, statSync } from 'node:fs';
import path from 'node:path';
import { comoErro } from './tipos.ts';
import { podarCopias } from './banco.ts';
import { registrarErro } from './diagnostico.ts';

const DEPOIS_DE_ABRIR_MS = 20_000;
const CONFERIR_A_CADA_MS = 60 * 60 * 1000; // o Gyde pode ficar aberto de um dia para o outro
const FOLGA_NO_DISCO = 1024 * 1024 * 1024; // a cópia nunca deixa menos de 1 GB livre
const PAGINAS_POR_VEZ = 1000; // medido em 396 MB: 8 s no total, com o servidor parado no máximo 53 ms por vez

/** Devolve o arquivo criado, ou null se a de hoje já existe ou falta espaço no disco. */
export async function copiarBancoDoDia(arquivoBanco: string, pasta: string, agora = new Date()): Promise<string | null> {
  const dia = [agora.getFullYear(), agora.getMonth() + 1, agora.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const destino = path.join(pasta, `chat-diaria-${dia}.db`);
  if (existsSync(destino)) return null;
  mkdirSync(pasta, { recursive: true });
  const { bavail, bsize } = statfsSync(pasta);
  if (bavail * bsize < statSync(arquivoBanco).size + FOLGA_NO_DISCO) return null;
  // nome fixo até terminar: se o Gyde fechar no meio, a próxima recomeça por cima e nunca sobra meia cópia com nome de cópia boa
  const parcial = path.join(pasta, 'chat-diaria-parcial.db');
  for (const f of [parcial, `${parcial}-journal`]) rmSync(f, { force: true });
  // conexão própria, presa ao estado de agora: gravações do Gyde durante a cópia não a fazem recomeçar
  const origem = new DatabaseSync(arquivoBanco, { readOnly: true });
  try {
    origem.exec('BEGIN; SELECT COUNT(*) FROM sqlite_master');
    await backup(origem, parcial, { rate: PAGINAS_POR_VEZ });
  } finally { origem.close(); }
  // a cópia vem no modo WAL, que cria mais dois arquivos ao ser aberta; assim ela é um arquivo só, completo
  const copia = new DatabaseSync(parcial);
  try { copia.exec('PRAGMA journal_mode = DELETE'); } finally { copia.close(); }
  renameSync(parcial, destino);
  podarCopias(pasta, /^chat-diaria-(\d{4}-\d{2}-\d{2})\.db$/);
  return destino;
}

export function agendarCopiaDiaria(arquivoBanco: string, pasta: string): void {
  const copiar = () => void copiarBancoDoDia(arquivoBanco, pasta).catch((e: unknown) => registrarErro(comoErro(e), 'cópia diária do banco'));
  setTimeout(copiar, DEPOIS_DE_ABRIR_MS).unref();
  setInterval(copiar, CONFERIR_A_CADA_MS).unref();
}
