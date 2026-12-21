// Cadastro, login, confirmação de e-mail e sessões do Gyde.
import { randomBytes, randomInt, randomUUID, scrypt as scryptCb, createHash, timingSafeEqual } from 'node:crypto';
import express from 'express';
import nodemailer from 'nodemailer';
import type { Express, Request, Response, NextFunction } from 'express';
import type { ScryptOptions } from 'node:crypto';
import type { Db, Usuario } from './tipos.ts';
import { consulta, comoErro, erroGyde } from './tipos.ts';
import * as C from '../compartilhado/contratos.ts';
import { responder } from './contratos-servidor.ts';

interface LinhaUsuario extends Usuario { password_hash: string; email_verified: number; onboarded: number; created_at: number }

const scrypt = (senha: string, sal: Buffer, tamanho: number, opcoes: ScryptOptions) =>
  new Promise<Buffer>((ok, falha) => scryptCb(senha, sal, tamanho, opcoes, (e, chave) => (e ? falha(e) : ok(chave))));
const SESSION_COOKIE = 'gyde_session';
const COOKIE_CADASTRO = 'gyde_cadastro';
const SESSION_DAYS = 30;
const CODE_MINUTES = 15;
const MAX_CODE_ATTEMPTS = 5;

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const normEmail = (e: unknown) => String(e || '').trim().toLowerCase();
const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254;

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

async function checkPassword(password: string, stored: string) {
  const [, saltHex, keyHex] = String(stored).split('$');
  if (!saltHex || !keyHex) return false;
  const key = await scrypt(password, Buffer.from(saltHex, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(key, Buffer.from(keyHex, 'hex'));
}

function passwordProblem(p: unknown) {
  if (typeof p !== 'string' || p.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (p.length > 200) return 'Senha longa demais.';
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'Use letras e números na senha.';
  return null;
}

// Limite simples em memória: no máximo `max` tentativas por chave dentro da janela.
// Limite de tentativas: no máximo `max` por chave dentro da janela. Fica no banco, então reiniciar o servidor não
// zera a contagem de quem está tentando adivinhar uma senha. A chave vai como hash (sem e-mail nem IP no banco).
export function makeLimiter(db: Db, max: number, windowMs: number) {
  const contar = consulta<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM tentativas WHERE chave = ? AND em > ?');
  const anotar = db.prepare('INSERT INTO tentativas (chave, em) VALUES (?, ?)');
  const limpar = db.prepare('DELETE FROM tentativas WHERE em <= ?');
  let ultimaLimpeza = 0;
  return (key: string) => {
    const agora = Date.now();
    if (agora - ultimaLimpeza > 60_000) { limpar.run(agora - 24 * 60 * 60_000); ultimaLimpeza = agora; } // janela mais longa é bem menor que um dia
    const chave = sha256(`${max}:${windowMs}:${key}`);
    anotar.run(chave, agora);
    return (contar.get(chave, agora - windowMs)?.n ?? 0) <= max;
  };
}

function parseCookies(header = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const valor = part.slice(i + 1).trim();
    try { out[part.slice(0, i).trim()] = decodeURIComponent(valor); } catch { out[part.slice(0, i).trim()] = valor; } // cookie de outro programa em localhost
  }
  return out;
}

export function setupAuth(app: Express, db: Db, { log = console }: { log?: Pick<Console, 'log' | 'error'> } = {}) {
  const q = {
    userByEmail: consulta<LinhaUsuario>(db, 'SELECT * FROM users WHERE email = ?'),
    userById: consulta<LinhaUsuario>(db, 'SELECT * FROM users WHERE id = ?'),
    countUsers: consulta<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM users'),
    insertUser: db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'),
    setVerified: db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?'),
    setPassword: db.prepare('UPDATE users SET password_hash = ? WHERE id = ?'),
    insertSession: db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)'),
    sessionUser: consulta<LinhaUsuario>(db, `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
                             WHERE s.token_hash = ? AND s.expires_at > ?`),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    deleteUserSessions: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
    purgeSessions: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
    upsertCode: db.prepare(`INSERT INTO email_codes (user_id, purpose, code_hash, expires_at, attempts) VALUES (?, ?, ?, ?, 0)
                            ON CONFLICT(user_id, purpose) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0`),
    getCode: consulta<{ user_id: string; purpose: string; code_hash: string; expires_at: number; attempts: number }>(db, 'SELECT * FROM email_codes WHERE user_id = ? AND purpose = ?'),
    bumpCode: db.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE user_id = ? AND purpose = ?'),
    deleteCode: db.prepare('DELETE FROM email_codes WHERE user_id = ? AND purpose = ?'),
  };
  q.purgeSessions.run(Date.now());

  // ---------- E-mail ----------
  const smtpReady = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
  // "pessoal" (padrão): uma pessoa, no próprio computador, sem confirmação por e-mail.
  // "publico": várias pessoas num servidor; exige e-mail configurado para confirmar contas.
  const personal = process.env.GYDE_MODE !== 'publico';
  const devConsole = process.env.EMAIL_DEV_CONSOLE === '1';
  const transporter = smtpReady
    ? nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 465),
        secure: Number(process.env.SMTP_PORT || 465) === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      })
    : null;
  const mailFrom = process.env.MAIL_FROM || (process.env.SMTP_USER ? `Gyde <${process.env.SMTP_USER}>` : 'Gyde');

  type Proposito = 'verify' | 'reset';
  async function sendCode(user: LinhaUsuario, purpose: Proposito) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    q.upsertCode.run(user.id, purpose, sha256(code), Date.now() + CODE_MINUTES * 60_000);
    const subject = purpose === 'verify' ? `${code} é o seu código do Gyde` : `${code} é o código para trocar sua senha do Gyde`;
    const intro = purpose === 'verify' ? 'Falta só confirmar seu e-mail para começar a usar o Gyde.' : 'Recebemos um pedido para trocar a senha da sua conta.';
    const text = `Oi, ${user.name}!\n\n${intro}\n\nSeu código: ${code}\n\nEle vale por ${CODE_MINUTES} minutos. Se não foi você, ignore este e-mail.\n\n— Gyde`;
    const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:440px;margin:auto;padding:24px;color:#1d1d1b">
      <h2 style="margin:0 0 12px">Oi, ${user.name.replace(/[<>&"]/g, '')}!</h2>
      <p>${intro}</p>
      <p style="font-size:32px;font-weight:700;letter-spacing:8px;background:#fff4dc;border-radius:12px;padding:14px;text-align:center">${code}</p>
      <p style="color:#6c6c66;font-size:13px">O código vale por ${CODE_MINUTES} minutos. Se não foi você, ignore este e-mail.</p></div>`;
    if (!transporter) {
      // Só para testes automáticos (variável EMAIL_DEV_CONSOLE=1). No uso normal, o e-mail é obrigatório.
      if (devConsole) {
        log.log(`\n  [Gyde] Código de ${purpose === 'verify' ? 'confirmação' : 'troca de senha'} para ${user.email}: ${code}\n`);
        return { delivered: false };
      }
      throw erroGyde('O envio de e-mail ainda não foi configurado. Quem cuida do servidor roda o ferramentas\\configurar-email.bat.', { status: 503 });
    }
    try {
      await transporter.sendMail({ from: mailFrom, to: user.email, subject, text, html });
    } catch (e) {
      const err = comoErro(e) as Error & { code?: string };
      log.error('[Gyde] Falha ao enviar e-mail:', err.code || '', err.message);
      throw erroGyde('Não consegui enviar o e-mail agora. Confira o endereço e tente de novo em instantes.', { status: 502 });
    }
    return { delivered: true };
  }

  function checkCode(user: LinhaUsuario, purpose: Proposito, code: unknown) {
    const row = q.getCode.get(user.id, purpose);
    if (!row || row.expires_at < Date.now()) return 'O código expirou. Peça um novo.';
    if (row.attempts >= MAX_CODE_ATTEMPTS) return 'Muitas tentativas erradas. Peça um novo código.';
    const ok = /^\d{6}$/.test(String(code || '')) && timingSafeEqual(Buffer.from(sha256(String(code))), Buffer.from(row.code_hash));
    if (!ok) { q.bumpCode.run(user.id, purpose); return 'Código incorreto.'; }
    q.deleteCode.run(user.id, purpose);
    return null;
  }

  // ---------- Sessão ----------
  const secureCookie = process.env.COOKIE_SECURE === '1';
  function startSession(res: Response, userId: string) {
    const token = randomBytes(32).toString('hex');
    const expires = Date.now() + SESSION_DAYS * 86_400_000;
    q.insertSession.run(sha256(token), userId, expires);
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secureCookie ? '; Secure' : ''}`);
  }
  function clearCookie(res: Response) {
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureCookie ? '; Secure' : ''}`);
  }
  // O token das extensões só abre o que elas usam: conversar e o agente do navegador. Tudo o mais (chaves, modo da IA,
  // Forja, que roda comandos no PC, cópia de segurança, memória...) fica só com quem entrou no app. Rota nova começa fechada.
  const ROTAS_DO_TOKEN: [string, RegExp][] = [
    ['GET', /^\/api\/(conversations|models|status)$/],
    ['POST', /^\/api\/conversations$/],
    ['GET', /^\/api\/conversations\/[\w-]+$/],
    ['POST', /^\/api\/conversations\/[\w-]+\/messages$/],
    ['POST', /^\/api\/agente\/passo$/],
    ['POST', /^\/api\/forja\/rascunho$/], // "Pedir à Forja" do VS Code: só guarda o pedido; nada roda sem a pessoa no app
    ['GET', /^\/images\/[\w.-]+$/],
  ];
  const permitidoAoToken = (metodo: string, caminho: string) => ROTAS_DO_TOKEN.some(([m, r]) => m === metodo && r.test(caminho));
  // Tokens de extensão (Authorization: Bearer gyde_...). Guardamos só o hash.
  const tq = {
    user: consulta<LinhaUsuario>(db, 'SELECT u.* FROM api_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?'),
    touch: db.prepare('UPDATE api_tokens SET last_used = ? WHERE token_hash = ?'),
    list: consulta<{ id: string; name: string; created_at: number; last_used: number | null }>(db, 'SELECT substr(token_hash, 1, 12) AS id, name, created_at, last_used FROM api_tokens WHERE user_id = ? ORDER BY created_at DESC'),
    insert: db.prepare('INSERT INTO api_tokens (token_hash, user_id, name, created_at) VALUES (?, ?, ?, ?)'),
    remove: db.prepare('DELETE FROM api_tokens WHERE user_id = ? AND substr(token_hash, 1, 12) = ?'),
    count: consulta<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM api_tokens WHERE user_id = ?'),
  };

  function currentUser(req: Request): LinhaUsuario | null {
    const bearer = /^Bearer (gyde_[0-9a-f]{48})$/.exec(req.get('authorization') || '')?.[1];
    if (bearer) {
      const h = sha256(bearer);
      const user = tq.user.get(h);
      if (user) tq.touch.run(Date.now(), h);
      return user || null;
    }
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
    return q.sessionUser.get(sha256(token), Date.now()) || null;
  }
  const publicUser = (u: LinhaUsuario) => ({
    id: u.id, email: u.email, name: u.name, emailVerified: Boolean(u.email_verified),
    onboarded: Boolean(u.onboarded), profile: JSON.parse(u.profile || '{}'),
  });

  // Toda requisição que muda dados precisa deste cabeçalho: um site de terceiros não consegue enviá-lo (CSRF).
  app.use('/api', (req, res, next) => {
    if (req.method !== 'GET' && req.get('x-gyde') !== '1') return res.status(403).json({ error: 'Requisição recusada.' });
    next();
  });

  const loginLimiter = makeLimiter(db, 10, 15 * 60_000);
  const codeLimiter = makeLimiter(db, 5, 15 * 60_000);
  const ipKey = (req: Request) => req.ip || req.socket.remoteAddress || 'local';
  const r = express.Router();
  const wrap = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);

  // O código só confirma o cadastro feito (ou a senha usada) neste navegador. Sem isto, outra pessoa podia refazer o cadastro
  // pendente com a senha dela e esperar o dono do e-mail digitar o código.
  const marcaDoCadastro = (u: LinhaUsuario) => sha256(`cadastro:${u.password_hash}`);
  const marcarCadastro = (res: Response, u: LinhaUsuario) => res.setHeader('Set-Cookie', `${COOKIE_CADASTRO}=${marcaDoCadastro(u)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secureCookie ? '; Secure' : ''}`);

  r.post('/register', wrap(async (req, res) => {
    const email = normEmail(req.body?.email);
    const name = String(req.body?.name || '').trim().slice(0, 60);
    const password = req.body?.password;
    if (!name) return res.status(400).json({ error: 'Diga como podemos te chamar.' });
    if (!validEmail(email)) return res.status(400).json({ error: 'E-mail inválido.' });
    const problem = passwordProblem(password);
    if (problem) return res.status(400).json({ error: problem });
    if (!codeLimiter(`reg:${ipKey(req)}`)) return res.status(429).json({ error: 'Muitas tentativas. Espere alguns minutos.' });

    let user = q.userByEmail.get(email);
    if (user?.email_verified) return res.status(409).json({ error: 'Já existe uma conta com esse e-mail. Faça login.' });
    if (user) {
      // Cadastro anterior não confirmado: atualiza os dados e reenvia o código.
      q.setPassword.run(await hashPassword(password), user.id);
      db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, user.id);
    } else {
      const id = randomUUID();
      q.insertUser.run(id, email, name, await hashPassword(password), Date.now());
    }
    user = q.userByEmail.get(email)!;
    if (personal) {
      // Modo pessoal: a conta só existe neste computador, então não há e-mail para confirmar.
      q.setVerified.run(user.id);
      startSession(res, user.id);
      return res.status(201).json({ user: publicUser(q.userById.get(user.id)!) });
    }
    const { delivered } = await sendCode(user, 'verify');
    marcarCadastro(res, user);
    res.status(201).json({ needsVerification: true, email, delivered });
  }));

  r.post('/verify', wrap(async (req, res) => {
    const user = q.userByEmail.get(normEmail(req.body?.email));
    if (!user) return res.status(400).json({ error: 'Conta não encontrada.' });
    if (!codeLimiter(`verify:${user.id}`)) return res.status(429).json({ error: 'Muitas tentativas. Espere alguns minutos.' });
    if (parseCookies(req.headers.cookie)[COOKIE_CADASTRO] !== marcaDoCadastro(user)) return res.status(400).json({ error: 'Este cadastro foi feito em outro navegador ou refeito depois. Entre com a sua senha para receber outro código ou cadastre-se de novo.' });
    const problem = checkCode(user, 'verify', req.body?.code);
    if (problem) return res.status(400).json({ error: problem });
    q.setVerified.run(user.id);
    startSession(res, user.id);
    res.json({ user: publicUser(q.userById.get(user.id)!) });
  }));

  r.post('/resend', wrap(async (req, res) => {
    const user = q.userByEmail.get(normEmail(req.body?.email));
    if (!codeLimiter(`resend:${normEmail(req.body?.email)}`)) return res.status(429).json({ error: 'Espere alguns minutos antes de pedir outro código.' });
    // Resposta igual exista ou não a conta, para não revelar quem está cadastrado.
    let delivered = false;
    if (user && !user.email_verified) ({ delivered } = await sendCode(user, 'verify'));
    res.json({ ok: true, delivered });
  }));

  r.post('/login', wrap(async (req, res) => {
    const email = normEmail(req.body?.email);
    if (!loginLimiter(`login:${ipKey(req)}`) || !loginLimiter(`login:${email}`)) {
      return res.status(429).json({ error: 'Muitas tentativas. Espere alguns minutos.' });
    }
    const user = q.userByEmail.get(email);
    const ok = user && (await checkPassword(String(req.body?.password || ''), user.password_hash));
    if (!ok) return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    if (!user.email_verified && personal) q.setVerified.run(user.id); // contas antigas não confirmadas
    else if (!user.email_verified) {
      const { delivered } = await sendCode(user, 'verify');
      marcarCadastro(res, user);
      return res.status(403).json({ needsVerification: true, email, delivered, error: 'Confirme seu e-mail para entrar.' });
    }
    startSession(res, user.id);
    res.json({ user: publicUser(user) });
  }));

  r.post('/logout', (req, res) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token) q.deleteSession.run(sha256(token));
    clearCookie(res);
    res.json({ ok: true });
  });

  r.post('/forgot', wrap(async (req, res) => {
    if (personal) return res.status(400).json({ local: true, error: 'No modo pessoal não há e-mail: troque a senha pela tela "Esqueci minha senha" do app de desktop ou com o redefinir-senha.bat (pasta ferramentas do projeto).' });
    const email = normEmail(req.body?.email);
    if (!codeLimiter(`forgot:${email}`) || !codeLimiter(`forgot-ip:${ipKey(req)}`)) {
      return res.status(429).json({ error: 'Espere alguns minutos antes de pedir outro código.' });
    }
    const user = q.userByEmail.get(email);
    let delivered = false;
    if (user) ({ delivered } = await sendCode(user, 'reset'));
    res.json({ ok: true, delivered });
  }));

  r.post('/reset', wrap(async (req, res) => {
    const user = q.userByEmail.get(normEmail(req.body?.email));
    if (!user) return res.status(400).json({ error: 'Código incorreto.' });
    if (!codeLimiter(`reset:${user.id}`)) return res.status(429).json({ error: 'Muitas tentativas. Espere alguns minutos.' });
    const pwProblem = passwordProblem(req.body?.password);
    if (pwProblem) return res.status(400).json({ error: pwProblem });
    const problem = checkCode(user, 'reset', req.body?.code);
    if (problem) return res.status(400).json({ error: problem });
    q.setPassword.run(await hashPassword(req.body.password), user.id);
    q.setVerified.run(user.id); // quem recebeu o código no e-mail provou que é dono dele
    q.deleteUserSessions.run(user.id); // derruba sessões antigas
    startSession(res, user.id);
    res.json({ user: publicUser(q.userById.get(user.id)!) });
  }));

  // App de desktop, modo pessoal: troca de senha sem e-mail. Só o processo principal do Electron conhece o segredo
  // (gerado a cada abertura) e ele só chama esta rota depois de a pessoa confirmar numa janela nativa do Windows.
  const SEGREDO_DESKTOP = process.env.GYDE_SEGREDO_DESKTOP || '';
  r.post('/redefinir-local', wrap(async (req, res) => {
    const enviado = Buffer.from(String(req.get('x-gyde-desktop') || ''));
    const esperado = Buffer.from(SEGREDO_DESKTOP);
    if (!personal || !SEGREDO_DESKTOP || enviado.length !== esperado.length || !timingSafeEqual(enviado, esperado)) {
      return res.status(403).json({ error: 'Só o app de desktop do Gyde pode trocar a senha assim.' });
    }
    const user = q.userByEmail.get(normEmail(req.body?.email));
    if (!user) return res.status(400).json({ error: 'Não existe conta com esse e-mail neste computador.' });
    const pwProblem = passwordProblem(req.body?.password);
    if (pwProblem) return res.status(400).json({ error: pwProblem });
    q.setPassword.run(await hashPassword(req.body.password), user.id);
    q.setVerified.run(user.id);
    q.deleteUserSessions.run(user.id); // sai de todos os lugares onde estava logada
    res.json({ ok: true });
  }));

  r.get('/me', (req, res) => {
    const user = currentUser(req);
    res.json({ user: user ? publicUser(user) : null, mode: personal ? 'pessoal' : 'publico', emailMode: smtpReady ? 'smtp' : devConsole ? 'console' : 'off' });
  });

  app.use('/api/auth', express.json({ limit: '20kb' }), r);

  // Exige login (e e-mail confirmado) no resto da API.
  function requireAuth(req: Request, res: Response, next: NextFunction) {
    const user = currentUser(req);
    if (!user || !user.email_verified) return res.status(401).json({ error: 'Faça login para continuar.' });
    if (req.get('authorization') && !permitidoAoToken(req.method, req.originalUrl.split('?')[0] ?? '')) {
      return res.status(403).json({ error: 'O token das extensões só serve para conversar. Chaves, configurações, Forja e dados ficam no app do Gyde.' });
    }
    req.user = user;
    next();
  }

  // Gerenciar tokens de extensão (exige login normal pelo site, não pelo próprio token).
  const viaCookie = (req: Request, res: Response, next: NextFunction) => {
    if (req.get('authorization')) return res.status(403).json({ error: 'Gerencie os tokens pelo site do Gyde.' });
    requireAuth(req, res, next);
  };
  app.get('/api/tokens', viaCookie, (req, res) => responder(res, C.Tokens, { tokens: tq.list.all(req.user.id) }));
  app.post('/api/tokens', express.json({ limit: '4kb' }), viaCookie, (req, res) => {
    if ((tq.count.get(req.user.id)?.n ?? 0) >= 10) return res.status(400).json({ error: 'Limite de 10 tokens. Revogue um antigo.' });
    const name = String(req.body?.name || 'Extensão').trim().slice(0, 60) || 'Extensão';
    const token = `gyde_${randomBytes(24).toString('hex')}`;
    tq.insert.run(sha256(token), req.user.id, name, Date.now());
    responder(res, C.TokenNovo, { token, tokens: tq.list.all(req.user.id) }, 201); // o token aparece só agora
  });
  app.delete('/api/tokens/:id', viaCookie, (req, res) => {
    tq.remove.run(req.user.id, String(req.params.id).slice(0, 12));
    responder(res, C.Tokens, { tokens: tq.list.all(req.user.id) });
  });

  return { requireAuth, publicUser, smtpReady, firstUser: () => q.countUsers.get()?.n === 1 };
}
