// Busca nas conversas: acha o que a pessoa digitou no título ou em qualquer mensagem, com ou sem acento, em qualquer pedaço
// de palavra e com símbolos (C++, =>). O índice busca_mensagens (migração 8) guarda os grupos de 3 letras de cada mensagem
// e só aponta as candidatas; quem decide é a conferência no texto (os grupos podem estar soltos na mesma mensagem).
import { setTimeout as esperar } from 'node:timers/promises';
import type { Db } from './tipos.ts';
import { consulta, comoErro } from './tipos.ts';
import type { TResumoConversa } from '../compartilhado/contratos.ts';
import { registrarErro } from './diagnostico.ts';
import { normalizar } from './ia/pesquisa.ts';

const LIMITE = 200; // conversas por busca
const LOTE = 100; // mensagens postas no índice de cada vez
const PAUSA_MS = 20; // folga mínima para o servidor atender entre um lote e outro
const MAIOR_TERMO = 200;

// as formas com acento de cada letra ("a": àáâãä...), para "funcao" achar "função"
const COM_ACENTO = new Map<string, string>();
for (const [de, ate] of [[0xc0, 0x24f], [0x1e00, 0x1eff]] as const) {
  for (let codigo = de; codigo <= ate; codigo++) {
    const letra = String.fromCodePoint(codigo), base = normalizar(letra);
    if (base !== letra.toLowerCase()) COM_ACENTO.set(base, (COM_ACENTO.get(base) ?? '') + letra);
  }
}

// Cada letra do termo vale com qualquer acento, inclusive o acento solto depois da letra (texto vindo do Mac). Montar a
// expressão uma vez por busca é 20 vezes mais rápido que tirar os acentos de cada mensagem.
function semAcento(termo: string): RegExp {
  const letras = [...termo].map((letra) => {
    const base = normalizar(letra);
    const iguais = `${letra}${[...base].length === 1 ? base : ''}`.replace(/[\\\]^-]/g, '\\$&');
    return `[${iguais}${COM_ACENTO.get(base) ?? ''}]\\p{M}*`;
  });
  return new RegExp(letras.join(''), 'iu');
}

// O índice não responde a menos de 3 letras nem a marcas soltas (ele as ignora ao juntar as letras, e os grupos não
// batem). Esses termos leem as mensagens, como antes do índice.
function cabeNoIndice(termo: string): boolean {
  const letras = [...termo].length;
  return letras >= 3 && letras <= MAIOR_TERMO && !/[\p{M}\0]/u.test(termo);
}

// sempre entre aspas: nada do que a pessoa digita vira comando do FTS5
function grupos(termo: string): string {
  const letras = [...termo];
  const todos = new Set(letras.slice(2).map((_, i) => letras.slice(i, i + 3).join('')));
  return [...todos].map((g) => `"${g.replaceAll('"', '""')}"`).join(' ');
}

export interface Busca { procurar(userId: string, termo: string): TResumoConversa[]; completarIndice(): Promise<void> }

export function criarBusca(db: Db): Busca {
  let procurado = /(?!)/; // o termo da busca em andamento (o banco responde na hora: nunca há duas ao mesmo tempo)
  db.function('tem_o_termo', (texto) => (procurado.test(String(texto)) ? 1 : 0));

  const conversas = (titulo: string, mensagem: string) => consulta<TResumoConversa>(db, `SELECT c.id, c.title, c.model, c.pinned, c.updated_at FROM conversations c
    WHERE c.user_id = ? AND (${titulo} OR EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND ${mensagem}))
    ORDER BY c.pinned DESC, c.updated_at DESC LIMIT ${LIMITE}`);
  const candidata = 'm.rowid IN (SELECT rowid FROM busca_mensagens WHERE busca_mensagens MATCH ?)';
  const igualNoTitulo = "c.title LIKE ? ESCAPE '\\'", igualNoTexto = "m.content LIKE ? ESCAPE '\\'";
  const lendoTudo = conversas(igualNoTitulo, igualNoTexto);
  const abrirIndice = () => ({
    exatas: conversas(igualNoTitulo, `${candidata} AND ${igualNoTexto}`),
    semAcento: conversas('tem_o_termo(c.title)', `${candidata} AND tem_o_termo(m.content)`),
    pendentes: consulta<{ id: number }>(db, `SELECT id FROM busca_pendentes LIMIT ${LOTE + 1}`),
    por: db.prepare('INSERT OR REPLACE INTO busca_mensagens(rowid, content) SELECT rowid, content FROM messages WHERE rowid IN (SELECT value FROM json_each(?))'),
    tirar: db.prepare('DELETE FROM busca_mensagens WHERE rowid IN (SELECT value FROM json_each(?) WHERE NOT EXISTS (SELECT 1 FROM messages WHERE rowid = value))'),
    feitas: db.prepare('DELETE FROM busca_pendentes WHERE id IN (SELECT value FROM json_each(?))'),
  });
  type Indice = ReturnType<typeof abrirIndice>;
  let indice: Indice | null = null; // null: a busca lê as mensagens, como antes de existir o índice
  let refeito = false;
  try { indice = abrirIndice(); } catch (e) { registrarErro(comoErro(e), 'índice da busca'); /* estragado a ponto de nem abrir */ }

  function emTransacao(fazer: () => void): void {
    db.exec('BEGIN IMMEDIATE');
    try { fazer(); db.exec('COMMIT'); } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
  }

  /** Passa um lote de pendentes para o índice. Devolve se ainda ficou alguma. */
  function indexarLote(q: Indice): boolean {
    const pendentes = q.pendentes.all();
    const lote = JSON.stringify(pendentes.slice(0, LOTE).map((p) => p.id));
    if (pendentes.length) emTransacao(() => { q.por.run(lote); q.tirar.run(lote); q.feitas.run(lote); });
    return pendentes.length > LOTE;
  }

  // O índice sai todo das mensagens: com defeito, é esvaziado e refeito (uma vez por abertura do Gyde). Se nem isso der
  // certo, a busca lê as mensagens até a próxima abertura.
  function refazer(e: unknown): void {
    registrarErro(comoErro(e), 'índice da busca');
    if (refeito) { indice = null; return; }
    refeito = true;
    try {
      emTransacao(() => db.exec("INSERT INTO busca_mensagens(busca_mensagens) VALUES ('delete-all'); INSERT OR IGNORE INTO busca_pendentes SELECT rowid FROM messages"));
    } catch (erro) { indice = null; registrarErro(comoErro(erro), 'índice da busca'); }
  }

  let preparo: Promise<void> | null = null;
  // Em lotes, soltando o servidor entre um e outro; se o Gyde fechar no meio, continua na próxima abertura.
  async function preparar(): Promise<void> {
    while (indice) {
      const inicio = performance.now();
      try { if (!indexarLote(indice)) return; } catch (e) { refazer(e); }
      await esperar(Math.max(PAUSA_MS, performance.now() - inicio)); // em computador lento, metade do tempo fica para o resto
    }
  }
  const completarIndice = (): Promise<void> => (preparo ??= preparar().finally(() => { preparo = null; }));

  function peloIndice(q: Indice, userId: string, termo: string, padrao: string): TResumoConversa[] {
    const g = grupos(termo);
    procurado = semAcento(termo);
    const achadas = q.semAcento.all(userId, g);
    if (achadas.length < LIMITE) return achadas;
    // lista cheia: as que têm o termo escrito exatamente assim não podem sair para dar lugar a outras mais recentes
    const exatas = q.exatas.all(userId, padrao, g, padrao);
    const ids = new Set(exatas.map((c) => c.id));
    return [...exatas, ...achadas.filter((c) => !ids.has(c.id))].slice(0, LIMITE).sort((a, b) => b.pinned - a.pinned || b.updated_at - a.updated_at);
  }

  return {
    procurar(userId, digitado) {
      const termo = digitado.toWellFormed(); // meio emoji vira o mesmo símbolo que o banco guarda
      const padrao = `%${termo.replace(/[\\%_]/g, '\\$&')}%`; // % e _ procurados como texto
      if (indice && cabeNoIndice(termo)) {
        try { if (!indexarLote(indice)) return peloIndice(indice, userId, termo, padrao); } catch (e) { refazer(e); }
        void completarIndice(); // muita coisa fora do índice: ele se completa em segundo plano e esta busca lê as mensagens
      }
      return lendoTudo.all(userId, padrao, padrao);
    },
    completarIndice,
  };
}
