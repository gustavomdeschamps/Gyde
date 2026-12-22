// O que as ferramentas de medição têm em comum: opções da linha de comando, chaves do .env (nunca mostradas) e contas simples.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { redigir } from '../pacotes/servidor/seguranca.ts';

export const RAIZ = path.join(import.meta.dirname, '..');
export const arg = (nome, padrao) => { const i = process.argv.indexOf(`--${nome}`); return i > 0 ? process.argv[i + 1] : padrao; };

// --env caminho: usa o .env de outra pasta (numa cópia de trabalho do git ele não existe)
export const lerEnv = () => Object.fromEntries(readFileSync(arg('env', path.join(RAIZ, '.env')), 'utf8').split(/\r?\n/)
  .filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));

// mensagem de erro sem chaves e sem o número da conta da pessoa no provedor
export const limparErro = (t) => redigir(String(t)).replace(/org_[A-Za-z0-9]{10,}/g, 'org_[oculto]').replace(/account '[^']+'/gi, "account '[oculto]'");

export const espera = (ms) => new Promise((r) => setTimeout(r, ms));
export const mediana = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
