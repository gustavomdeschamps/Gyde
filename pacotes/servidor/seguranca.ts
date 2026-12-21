// Proteções da Forja que não dependem do modelo obedecer: caminhos, segredos, ambiente dos comandos e risco dos comandos.
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';

// Arquivos que nunca são lidos, mostrados, enviados ao modelo, editados ou apagados.
export const ARQUIVO_SECRETO = new RegExp([
  String.raw`(^|[\\/])\.env($|\.)`, String.raw`(^|[\\/])\.envrc$`,
  String.raw`(^|[\\/])\.ssh([\\/]|$)`, String.raw`(^|[\\/])\.aws([\\/]|$)`, String.raw`(^|[\\/])\.azure([\\/]|$)`, String.raw`(^|[\\/])\.gnupg([\\/]|$)`,
  String.raw`(^|[\\/])\.docker[\\/]config\.json$`, String.raw`(^|[\\/])\.kube[\\/]config$`,
  String.raw`(^|[\\/])id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$`, String.raw`\.(pem|key|p12|pfx|jks|keystore|kdbx|ppk|asc)$`,
  String.raw`(^|[\\/])\.(npmrc|pypirc|netrc|git-credentials|pgpass)$`, String.raw`(^|[\\/])credentials(\.json)?$`,
  String.raw`(^|[\\/])(secrets?|segredos?|senhas?|credenciais|service[-_]?account)[^\\/]*\.(json|ya?ml|toml|txt)$`, String.raw`(^|[\\/])google-services\.json$`,
  String.raw`(^|[\\/])(cookies|login data|web data)$`, String.raw`\.(sqlite|db)-?(wal|shm)?$`,
].join('|'), 'i');

// Trechos que parecem chaves, tokens ou senhas: trocados por [segredo removido] antes de ir para o modelo ou para a tela.
const PADROES = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\b(sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|gho_[A-Za-z0-9]{30,}|glpat-[A-Za-z0-9_-]{20,})\b/g,
  /\b(AIza[0-9A-Za-z_-]{30,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}|freellmapi-[A-Za-z0-9_-]{10,}|nvapi-[A-Za-z0-9_-]{20,}|hf_[A-Za-z0-9]{30,}|npm_[A-Za-z0-9]{30,})\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, // JWT
];
// nome de segredo seguido de um valor (senha: "...", API_KEY=...)
const ATRIBUICAO = /((?:api[_-]?key|secret|token|passw(?:or)?d|senha|client[_-]?secret|auth)\s*["']?\s*[:=]\s*)(["']?)([^\s"'`,;]{8,})/gi;
// valor sem aspas que é código e não segredo: chamada ou índice (pegar(...), env[...]), caminho com pontos (req.body.senha)
// ou nome em camelCase (senhaDigitada). Trocar isso estragava o código que o modelo lia para editar.
const VALOR_E_CODIGO = /^[^\w$]*[A-Za-z_$][\w$]*(\??\.[A-Za-z_$][\w$]*)*[([]|^[A-Za-z_$][\w$]*(\??\.[A-Za-z_$][\w$]*)+[)\]};:]*$|^[a-z]+([A-Z][a-z]+)+[)\]};:]*$/;
const LINHA_DE_ENV = /^\s*(export\s+)?[A-Z][A-Z0-9_]*=$/; // CHAVE=valor, como num .env: sempre some
// Valor exato das chaves que o Gyde carregou (.env): some de qualquer texto, mesmo sem formato reconhecível (a chave do
// Mistral, por exemplo, não tem prefixo). Lido na hora, porque a chave pode ser trocada sem reiniciar.
const NOME_DE_SEGREDO = /(KEY|TOKEN|SECRET|PASSWORD|SENHA)$/i;
const valoresSecretos = () => Object.entries(process.env).filter(([k, v]) => NOME_DE_SEGREDO.test(k) && typeof v === 'string' && v.length >= 12).map(([, v]) => v as string);
export function redigir(texto: unknown): string {
  let t = String(texto ?? '');
  for (const v of valoresSecretos()) if (t.includes(v)) t = t.replaceAll(v, '[segredo removido]');
  for (const p of PADROES) t = t.replace(p, '[segredo removido]');
  return t.replace(ATRIBUICAO, (tudo: string, nome: string, aspas: string, valor: string, pos: number, texto: string) => {
    const linha = texto.slice(texto.lastIndexOf('\n', pos) + 1, pos) + nome;
    if (!aspas && VALOR_E_CODIGO.test(valor) && !LINHA_DE_ENV.test(linha)) return tudo;
    return `${nome}${aspas}[segredo removido]`;
  });
}

// Variáveis de ambiente que não passam para os comandos da Forja (ex.: as chaves do .env do próprio Gyde).
const VAR_SECRETA = /(KEY|TOKEN|SECRET|PASS|PWD|SENHA|CREDENTIAL|SMTP|COOKIE|SESSION|AUTH|PRIVATE)/i;
export function ambienteLimpo(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!VAR_SECRETA.test(k) && !/^(FREELLMAPI|CLOUDFLARE|GEMINI|GYDE_|OLLAMA)/i.test(k)) env[k] = v;
  return { ...env, ...extra };
}

// Resolve um caminho relativo dentro da pasta do projeto e garante que ele não escapa dela,
// nem com "..", nem com caminho absoluto, nem por atalhos (links simbólicos/junções) que apontem para fora.
export function caminhoSeguro(pastaReal: string, rel: unknown): string {
  const alvo = path.resolve(pastaReal, String(rel ?? '.'));
  const dentro = (p: string) => p === pastaReal || p.toLowerCase().startsWith(pastaReal.toLowerCase() + path.sep);
  if (!dentro(alvo)) throw new Error(`O caminho "${rel}" está fora da pasta do projeto.`);
  // o pedaço que já existe é resolvido de verdade (segue links) e precisa continuar dentro
  let existente = alvo;
  while (!existsSync(existente) && existente !== pastaReal) existente = path.dirname(existente);
  // os dois lados resolvidos do mesmo jeito: no Windows a pasta pode vir com nome curto (RUNNER~1) e o caminho
  // resolvido com o nome longo, e isso não pode parecer "fora da pasta"
  const real = realpathSync.native(existente);
  const base = existsSync(pastaReal) ? realpathSync.native(pastaReal) : pastaReal;
  const dentroReal = (p: string) => dentro(p) || p === base || p.toLowerCase().startsWith(base.toLowerCase() + path.sep);
  if (!dentroReal(real)) throw new Error(`O caminho "${rel}" aponta (por atalho) para fora da pasta do projeto.`);
  // no Windows, "arquivo::$DATA" abre o mesmo arquivo com outro nome, e ENV~1 é o nome curto de .env: vale o nome real
  if (process.platform === 'win32' && path.relative(pastaReal, alvo).includes(':')) throw new Error(`O caminho "${rel}" não é válido.`);
  if ([path.relative(pastaReal, alvo), path.relative(base, real), path.relative(pastaReal, real)].some((p) => ARQUIVO_SECRETO.test(p))) throw new Error(`"${rel}" é um arquivo de senhas ou chaves: a Forja não mexe nele.`);
  return alvo;
}

// Comandos: bloqueado (nunca roda), confirmar (só com o OK do usuário) ou livre.
type Regra = [RegExp, string];
const BLOQUEADO: Regra[] = [
  [/\bformat(\.com)?\s+[a-z]:/i, 'formata um disco'], [/\b(shutdown|restart-computer|stop-computer|logoff)\b/i, 'desliga ou reinicia o computador'],
  [/\b(diskpart|bcdedit|vssadmin|wbadmin|bootrec)\b/i, 'mexe no disco ou na inicialização do Windows'],
  [/\breg(\.exe)?\s+(delete|add|import)\b/i, 'altera o registro do Windows'], [/\b(set-executionpolicy|set-mppreference|netsh\s+advfirewall)\b/i, 'desativa proteções do sistema'],
  [/\bnet\s+(user|localgroup)\b/i, 'mexe em contas do Windows'], [/\bcipher\s+\/w/i, 'apaga o espaço livre do disco'], [/:\(\)\s*\{/, 'trava o computador (fork bomb)'],
  [/\b(rm|del|erase|rd|rmdir|remove-item)\b[^|;&]*\s(\/|~|[a-z]:\\?)(\s|$|["'])/i, 'apaga a raiz de um disco'],
  // só com a letra do disco ou no começo do caminho: "tests\users.test.js" é um arquivo do projeto
  [/((^|[^a-z])[a-z]:[\\/]+|(^|[\s"'=(,;&|<>])\\+)(windows|program files( \(x86\))?|programdata|users)([\\/\s"']|$)/i, 'mexe em pastas do sistema ou de outros usuários'],
  [/(%|\$env:)(windir|systemroot|systemdrive|programfiles|programdata|appdata|localappdata|userprofile|homepath|homedrive|public|allusersprofile)\b/i, 'mexe em pastas do sistema ou de outros usuários'],
  [/\b(mimikatz|lsass|sekurlsa|procdump)\b/i, 'tenta roubar senhas do sistema'],
  [/\b(schtasks|sc(\.exe)?\s+(create|config|delete)|new-service)\b/i, 'cria tarefas ou serviços no Windows'],
  [/(%[a-z_]*(key|token|secret|pass)[a-z_]*%|\$env:[a-z_]*(key|token|secret|pass))/i, 'tenta ler segredos das variáveis de ambiente'],
  [/(^|[\s"'\\/:=*])\.env\b|\.(pem|key|ppk)\b|\bid_(rsa|ed25519)\b|\.ssh[\\/]/i, 'tenta ler arquivos de senhas ou chaves'],
];
const CONFIRMAR: Regra[] = [
  [/\b(rm|del|erase|rd|rmdir|remove-item|rimraf|unlink)\b/i, 'apaga arquivos'],
  [/\bgit\s+(push|reset|clean|checkout|switch|restore|rebase|merge|pull|stash|commit|am|apply|cherry-pick|revert|branch\s+-D|filter-branch)\b/i, 'altera os arquivos, os commits ou publica pelo Git'],
  [/\b(npx|npm\s+(exec|x|init|create)|pnpm\s+(dlx|create)|yarn\s+(dlx|create)|bunx|git\s+clone|(npm|pnpm)\s+(ci|link))\s*($|[^\s-]|--yes|-y)/i, 'baixa e roda código da internet'],
  [/\b(npm|pnpm|yarn)\s+(publish|unpublish|deprecate)\b|\bvsce\s+publish\b|\btwine\s+upload\b/i, 'publica um pacote na internet'],
  [/\b(npm|pnpm|yarn|pip|pip3|py\s+-m\s+pip|python\s+-m\s+pip|winget|choco|scoop)\s+(i|install|add|update|upgrade|uninstall|remove)\b/i, 'instala ou remove programas e pacotes (baixa e roda código da internet)'],
  [/\b(curl|wget|invoke-webrequest|iwr|invoke-restmethod|irm|certutil|bitsadmin|ftp|scp|ssh)\b/i, 'acessa a internet ou outro computador'],
  [/\b(powershell|pwsh)\b.*\b(-enc|-encodedcommand)\b/i, 'roda um comando codificado'],
  [/\b(move|mv|ren|rename|move-item|rename-item)\b/i, 'move ou renomeia arquivos'],
  [/\b(docker|kubectl|terraform|vercel|netlify|firebase\s+deploy|gh\s+(repo|release|pr\s+merge))\b/i, 'mexe em serviços externos ou faz deploy'],
];
// Rodam direto só os comandos conhecidos de testar, conferir, compilar e ler. O que não está aqui pergunta antes: uma lista
// do que é perigoso sempre deixa passar alguma coisa.
const SCRIPT = String.raw`(test|build|lint|check|typecheck|type-check|types|format|compile|coverage|unit|e2e|verify|validate|start|dev)([:.-][\w:.-]+)?`;
const LIVRES = [
  new RegExp(String.raw`^(npm|pnpm|yarn|bun)(\.cmd)?\s+(test|t|(run(-script)?\s+)?${SCRIPT})(\s|$)`, 'i'),
  /^(npm|pnpm|yarn)\s+(ls|list|outdated|audit(?!\s+fix)|why|-v|--version)(\s|$)/i, /^npx\s+(--no-install|--no)\s/i,
  /^(node|deno|bun|php|ruby|python3?|py|java|javac|pytest|vitest|jest|mocha|ava|tsc|tsx|eslint|stylelint|prettier|ruff|mypy|flake8|black|phpunit|rspec|gcc|g\+\+|clang|rustc)(\.exe)?(\s|$)/i,
  /^(cargo\s+(build|test|check|clippy|fmt|run)|go\s+(build|test|vet|run|fmt|version)|dotnet\s+(build|test|run)|(\.[\\/])?(mvnw?|gradlew?)(\.cmd|\.bat)?\s+[^&|]*\b(test|build|compile|verify|package|check)|composer\s+test|make\s+(test|build|check|lint)|deno\s+(test|check|lint))(\s|$)/i,
  /^git\s+(status|diff|log|show|rev-parse|ls-files|blame|branch|--version)(\s|$)(?!.*--(output|ext-diff))/i,
  /^(dir|ls|echo|type|cat|head|tail|more|findstr|grep|find|where|tree|cd|ver|wc|rem|exit)(\.exe)?(\s|$)/i, /^set\s+"?\w+=/i,
];
// código escrito direto no comando (node -e "...") que mexe em arquivo, processo ou rede
const CODIGO_SOLTO = /^(node|deno|bun|php|ruby|python3?|py)\b.*\s(-e|-p|-pe|-c|-r|eval|--eval|--print)(\s|=|")/i;
const CODIGO_ARRISCADO = /\b(fs|child_process|rmSync|rm|unlink\w*|writeFile\w*|exec\w*|spawn\w*|fetch|https?|net|shutil|subprocess|socket|urllib|requests|os|open|system|remove|rmtree)\b|\bimport\s*\(/i;
// *.js pode; *, .en* e *.env podem trazer o arquivo de senhas junto
const CURINGA_AMPLO = (parte: string) => (parte.match(/[^\s"']*[*?][^\s"']*/g) ?? []).some((t) => { const nome = t.split(/[\\/]/).at(-1)!; return nome.startsWith('.') || !/\.(?!env$)[a-z0-9]{1,5}$/i.test(nome); });

export type NivelComando = 'bloqueado' | 'confirmar' | 'livre';
export function classificarComando(cmd: unknown): { nivel: NivelComando; motivo: string } {
  const c = String(cmd || '').trim();
  const confirmar = (motivo: string) => ({ nivel: 'confirmar' as const, motivo });
  const semEscape = c.replaceAll('^', ''); // d^el é del para o cmd
  for (const [re, motivo] of BLOQUEADO) if (re.test(c) || re.test(semEscape)) return { nivel: 'bloqueado', motivo };
  for (const [re, motivo] of CONFIRMAR) if (re.test(semEscape)) return confirmar(motivo);
  // o que está entre aspas é texto para o cmd (menos %VARIAVEL%): &, |, > e ^ só valem fora delas
  const textos: string[] = [];
  const fora = c.replace(/"[^"]*"/g, (t) => { textos.push(t); return `\u0001${textos.length - 1}\u0001`; });
  if (/["^\r\n]/.test(fora)) return confirmar('usa aspas, quebras de linha ou ^ de um jeito que esconde o que ele faz');
  if (/%[^%\s]+%/.test(c)) return confirmar('usa variáveis do Windows, que podem esconder o que ele faz');
  const semSaida = fora.replace(/2>&1|[12]?>\s*nul\b/gi, ''); // jogar a saída fora não grava nada
  if (semSaida.includes('>')) return confirmar('grava a saída do comando num arquivo');
  for (const parte of semSaida.split(/&&|\|\||[&|]/).map((p) => p.trim()).filter(Boolean)) {
    // eslint-disable-next-line no-control-regex -- \u0001 marca onde estava cada texto entre aspas
    const inteira = parte.replace(/\u0001(\d+)\u0001/g, (_m, i: string) => textos[Number(i)]!);
    if (!LIVRES.some((re) => re.test(parte))) return confirmar('não está entre os comandos que rodam direto (testar, compilar, conferir e ler)');
    if (CODIGO_SOLTO.test(inteira)) { if (CODIGO_ARRISCADO.test(inteira)) return confirmar('roda um código que mexe em arquivos, programas ou internet'); continue; }
    if (/(^|[\s"'=:\\/])\.\.([\\/\s"']|$)/.test(inteira) || /(^|[^a-z])[a-z]:[\\/]/i.test(inteira) || /(^|[\s"=])\\/.test(inteira)) return confirmar('usa um caminho de fora da pasta do projeto');
    if (!/^git\b/i.test(parte) && /~\d/.test(inteira)) return confirmar('usa um nome curto do Windows, que esconde qual é o arquivo');
    if (CURINGA_AMPLO(inteira)) return confirmar('usa um * que pode incluir arquivos de senhas');
  }
  return { nivel: 'livre', motivo: '' };
}
/** O endereço pedido é o deste computador? Barra um site que aponta o próprio domínio para 127.0.0.1 (DNS rebinding). */
export const hostLocal = (host: unknown): boolean => /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(String(host ?? ''));
