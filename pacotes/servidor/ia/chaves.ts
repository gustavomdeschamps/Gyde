// Mais de uma chave da mesma empresa: uma em uso e as outras de reserva, na mesma variável do .env, separadas por vírgula.
// A reserva só entra quando a empresa RECUSA a chave em uso (apagada, vencida, bloqueada). No limite de uso ninguém troca:
// os termos grátis não deixam contornar limites, e somar as cotas de várias chaves seria isso.
import { parseEnv } from 'node:util';

const DESCANSO = 10 * 60_000; // depois disso a chave recusada ganha outra chance: a recusa pode ter sido passageira
const recusadas = new Map<string, number>(); // chave → até quando fica de lado
/** Recusada há pouco: não vale tentar agora. */
export const deLado = (chave: string): boolean => (recusadas.get(chave) ?? 0) > Date.now();

export const chavesDe = (variavel: string): string[] => [...new Set((process.env[variavel] ?? '').split(',').map((c) => c.trim()).filter(Boolean))];

/** A chave em uso: a primeira que não foi recusada há pouco. Com todas recusadas, a primeira mesmo: quem chama recebe o erro. */
export const chaveDe = (variavel: string): string => { const todas = chavesDe(variavel); return todas.find((c) => !deLado(c)) ?? todas[0] ?? ''; };

/** Deixa a chave de lado e diz se há outra para tentar. */
export function recusarChave(variavel: string, chave: string): boolean {
  recusadas.set(chave, Date.now() + DESCANSO);
  return chavesDe(variavel).some((c) => !deLado(c));
}
export const aceitarChave = (chave: string): void => { recusadas.delete(chave); };
/** Na última vez em que foi usada ou testada, a empresa recusou. */
export const foiRecusada = (chave: string): boolean => recusadas.has(chave);

/** 401 é sempre a chave. 400 e 403 também servem para outras coisas (modelo bloqueado, moderação): só vale se a mensagem falar da chave e não de um modelo. */
export const recusouChave = (status: number, mensagem: string): boolean =>
  status === 401 || ((status === 400 || status === 403) && /(api|auth)[ _-]?key|authoriz|authentic|credential/i.test(mensagem) && !/\bmodel\b/i.test(mensagem));

/** Lê o .env. A mesma chave em várias linhas, ou "a","b" na mesma linha, vira uma lista: o leitor do Node ficaria com uma só. A última linha vem na frente. */
export function lerEnv(texto: string): NodeJS.Dict<string> {
  const env = parseEnv(texto), linhas = texto.split(/\r?\n/).map((l) => parseEnv(l.replace(/["']/g, '')));
  const listas = Object.keys(env).filter((nome) => nome.endsWith('_API_KEY')).map((nome) => [nome, [...new Set(linhas.toReversed().flatMap((l) => l[nome]?.split(',') ?? []).map((c) => c.trim()).filter(Boolean))]] as const);
  return { ...env, ...Object.fromEntries(listas.filter(([, chaves]) => chaves.length > 1).map(([nome, chaves]) => [nome, chaves.join(',')])) };
}
