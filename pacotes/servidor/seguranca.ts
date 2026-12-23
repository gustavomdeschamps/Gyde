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
  /\b(AIza[0-9A-Za-z_-]{30,}|AQ\.[0-9A-Za-z_-]{30,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}|freellmapi-[A-Za-z0-9_-]{10,}|nvapi-[A-Za-z0-9_-]{20,}|hf_[A-Za-z0-9]{30,}|npm_[A-Za-z0-9]{30,})\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, // JWT
];
// nome de segredo seguido de um valor (senha: "...", API_KEY=...)
const ATRIBUICAO = /((?:api[_-]?key|secret|token|passw(?:or)?d|senha|client[_-]?secret|auth)\s{0,20}["']?\s{0,20}[:=]\s{0,20})(["']?)([^\s"'`,;]{8,})/gi;
// Em arquivo de código, valor sem aspas costuma ser código: chamada ou índice (pegar(...), env[...]), caminho com pontos
// (req.body.senha), nome (senhaDigitada, senha_digitada) ou tipo (Observable<X>). Trocar isso estragava o que o modelo lia
// para editar. Em configuração, texto e saída de comando o mesmo formato pode ser a senha de verdade, e some sempre.
const ARQUIVO_DE_CODIGO = /\.([cm]?[jt]sx?|svelte|vue|astro|html?|py|rb|php|go|rs|java|kt|cs|c|h|cpp|hpp|swift|dart|luau?)$/i;
const VALOR_E_CODIGO = /^[^\w]*[A-Za-z_$][\w$]*([?!]?\.[A-Za-z_$][\w$]*)*[([<]|^[^\w]*[A-Za-z_$][\w$]*([?!]?\.[A-Za-z_$][\w$]*)+[^\w]*$|^[^\w]*[A-Za-z_$]+\d?[^\w]*$/;
const LINHA_DE_ENV = /^\s*(export\s+)?[A-Z][A-Z0-9_]*=$/; // CHAVE=valor, como num .env: sempre some
// Valor exato das chaves que o Gyde carregou (.env): some de qualquer texto, mesmo sem formato reconhecível (a chave do
// Mistral, por exemplo, não tem prefixo). Lido na hora, porque a chave pode ser trocada sem reiniciar. Uma variável pode ter
// várias chaves, separadas por vírgula (ia/chaves.ts): some cada uma.
const NOME_DE_SEGREDO = /(KEY|TOKEN|SECRET|PASSWORD|SENHA)$/i;
const valoresSecretos = () => Object.entries(process.env).flatMap(([k, v]) => (NOME_DE_SEGREDO.test(k) && v ? [v, ...v.split(',').map((c) => c.trim())] : [])).filter((v) => v.length >= 12);
/** arquivo: de onde o texto veio; só em arquivo de código um valor sem aspas pode ser mantido. */
export function redigir(texto: unknown, arquivo = ''): string {
  const codigo = ARQUIVO_DE_CODIGO.test(arquivo);
  let t = String(texto ?? '');
  for (const v of valoresSecretos()) if (t.includes(v)) t = t.replaceAll(v, '[segredo removido]');
  for (const p of PADROES) t = t.replace(p, '[segredo removido]');
  return t.replace(ATRIBUICAO, (tudo: string, nome: string, aspas: string, valor: string, pos: number, texto: string) => {
    const linha = texto.slice(texto.lastIndexOf('\n', pos) + 1, pos) + nome;
    if (codigo && !aspas && VALOR_E_CODIGO.test(valor) && !LINHA_DE_ENV.test(linha)) return tudo;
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
  [/(^|[\s"'\\/:=*])\.env\b|\.(pem|key|ppk)(?=$|[\s"'&|<>,;])|\bid_(rsa|ed25519)\b|\.ssh[\\/]/i, 'tenta ler arquivos de senhas ou chaves'],
];
// Motivos mais claros para o que não está em LIVRES (quem decide se pergunta é a lista LIVRES)
const CONFIRMAR: Regra[] = [
  [/\b(rm|del|erase|rd|rmdir|remove-item|rimraf|unlink)\b/i, 'apaga arquivos'],
  [/\bgit\s+(push|reset|clean|checkout|switch|restore|rebase|merge|pull|stash|commit|am|apply|cherry-pick|revert|branch\s+-D|filter-branch)\b/i, 'altera os arquivos, os commits ou publica pelo Git'],
  [/\b(npx|npm\s+(exec|x|init|create)|pnpm\s+(dlx|create)|yarn\s+(dlx|create)|bunx|git\s+clone|(npm|pnpm)\s+(ci|link))\s*($|[^\s-]|--yes|-y)/i, 'baixa e roda código da internet (se a ferramenta já está no projeto, use npx --no-install)'],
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
  new RegExp(String.raw`^(npm|pnpm|yarn)(\.cmd)?\s+(test|t|(run(-script)?\s+)?${SCRIPT})(\s|$)`, 'i'), new RegExp(String.raw`^bun\s+(test|run\s+${SCRIPT})(\s|$)`, 'i'),
  /^(npm|pnpm|yarn)\s+(ls|list|outdated|audit(?!\s+fix)|why|-v|--version)(\s|$)/i,
  /^npx\s+(--no-install|--no)\s+(tsc|vue-tsc|svelte-check|tsx|vitest|jest|mocha|ava|eslint|stylelint|prettier|playwright\s+test|(vite|next|astro)\s+(build|check|lint))(\s|$)/i,
  /^(node|php|ruby|python3?|py|java|javac|pytest|vitest|jest|mocha|ava|tsc|tsx|eslint|stylelint|prettier|ruff|mypy|flake8|black|phpunit|rspec|gcc|g\+\+|clang|rustc)(\.exe)?(\s|$)/i,
  /^(bun(\s+run)?|deno\s+run(\s+-\S+)*)\s+[^\s:]+\.[cm]?[jt]sx?(\s|$)/i,
  /^(cargo\s+(build|test|check|clippy|fmt|run)|go\s+(build|test|vet|run|fmt|version)|dotnet\s+(build|test|run)|(\.[\\/])?(mvnw?|gradlew?)(\.cmd|\.bat)?\s+[^&|]*\b(test|build|compile|verify|package|check)|composer\s+test|make\s+(test|build|check|lint)|deno\s+(test|check|lint))(\s|$)/i,
  /^git\s+(status|diff|log|show|rev-parse|ls-files|blame|--version)(\s|$)(?!.*--(output|ext-diff|no-index))/i,
  /^git\s+(branch(\s+(-a|-r|-v|-vv|--all|--list|--show-current))*|stash\s+list|remote(\s+-v)?|tag)$/i, // só as formas que listam
  /^(dir|ls|echo|type|cat|head|tail|more|findstr|grep|find|where|tree|cd|cd\.\.|ver|wc|rem|exit|mkdir|md)(\.exe)?(\s|$)/i, /^set\s+"?\w+=/i,
];
// Entre os que rodam direto, as formas que apagam, publicam, baixam ou leem a pasta inteira perguntam
const NEM_ASSIM: Regra[] = [
  [/^(npm|pnpm|yarn|bun|mvnw?|\.[\\/]mvnw?|gradlew?|\.[\\/]gradlew?|composer|make)\b.*(deploy|publi|release|upload|migrat|reset|seed|drop)/i, 'pode publicar o projeto ou mexer no banco de dados'],
  [/^(node|php|ruby|python3?|py)(\.exe)?(\s+-(?!(v|V|h|-version|-help)\s*$)\S*)*\s*$/i, 'roda um código que chega de outro comando'],
  [/^(python3?|py)(\.exe)?\s(.*\s)?-m\s*(?!\s|(unittest|pytest|py_compile|compileall|mypy|ruff|black|flake8|pylint|isort|doctest|coverage|json\.tool|timeit)\b)/i, 'roda um módulo do Python que pode instalar, publicar ou abrir um servidor'],
  [/^php\b.*(\s-S\b|\bartisan\s+(?!\s|(test|about|list|route:list)\b))/i, 'usa um comando do PHP que pode abrir um servidor ou mexer no banco de dados'],
  [/\bmanage\.py\s+(?!\s|(test|check|showmigrations)\b)/i, 'usa um comando do Django que pode mexer no banco de dados'],
  [/^ruby\b.*\brails\b(?!\s+test)/i, 'usa um comando do Rails que pode mexer no banco de dados'],
  [/^node\b.*\bnode_modules\b/i, 'roda um programa de um pacote instalado'],
  [/^go\s+run\b.*(@|\s[\w-]+\.[a-z]{2,}\/)/i, 'baixa e roda código da internet'],
  [/^find\b.*\s-(delete|exec|ok|fprint|fls)/i, 'apaga arquivos ou roda outro programa'],
  [/^grep\b.*\s(-[a-z]*r|--recursive|--directories|-d)/i, 'lê todos os arquivos da pasta, inclusive os de senhas'],
  [/^set\s+"?(path|pathext|comspec|node_options|node_path|python\w*)=/i, 'muda quais programas os comandos usam'],
];
// código escrito direto no comando (node -e "...") que mexe em arquivo, processo ou rede
const CODIGO_SOLTO = /^(node|python3?|py)(\.exe)?\s(.*\s)?(-[a-z]*[cepr]|--eval|--print|--require|--import)(\s|=|"|$)/i;
const CODIGO_SEMPRE_PERGUNTA = /^(php|ruby)(\.exe)?\s(.*\s)?-[a-z]*[er]/i;
const CODIGO_ARRISCADO = /\b(fs|child_process|worker_threads|vm|rm\w*|unlink\w*|write\w*|append\w*|copy\w*|rename\w*|mkdir\w*|truncate\w*|chmod\w*|createWriteStream|exec\w*|spawn\w*|fork|eval|Function|getBuiltinModule|binding|dlopen|fetch|https?2?|net|dgram|shutil|pathlib|subprocess|socket|urllib|requests|ctypes|importlib|__import__|os|io|glob|open|system|remove\w*|kill)\b|\bimport\s*\(/i;
// *.js pode; *, .en*, *.env, *.local ou *.json podem trazer um arquivo de senhas junto. Quem só lista nomes não lê nada.
const SO_LISTA = /^(dir|ls|tree|where)\b/i;
const CURINGA_AMPLO = (parte: string) => (parte.match(/[^\s"']*[*?][^\s"']*/g) ?? []).some((t) => { const nome = t.split(/[\\/]/).at(-1)!; return nome.startsWith('.') || !/\.([cm]?[jt]sx?|svelte|vue|astro|s?css|less|html?|md|py|rb|php|go|rs|java|kt|cs|c|h|cpp|hpp|swift|dart|luau?)$/i.test(nome); });
const FORA_DA_PASTA = [
  /(^|[\s"'=:\\/,;(])\.\.([\\/\s"',;]|$)/, /(^|[^a-z/])[a-z]:/i, /(^|[\s"=,;(])\\/, // .., D: e \pasta
  /(^|[\s"=,;(])\/[^\s"/]{2,}[/.]/, // /pasta/arquivo
];
const USA_BARRA_COMO_OPCAO = /^(dir|findstr|find|where|tree|type|more|cd|echo|rem|dotnet|ver|exit|mkdir|md)\b/i; // dir /b
const MAX_COMANDO = 4000; // maior que isso não é um comando do dia a dia, e as regras abaixo ficariam lentas

export type NivelComando = 'bloqueado' | 'confirmar' | 'livre';
export function classificarComando(cmd: unknown): { nivel: NivelComando; motivo: string } {
  const c = String(cmd || '').trim();
  const confirmar = (motivo: string) => ({ nivel: 'confirmar' as const, motivo });
  if (c.length > MAX_COMANDO) return { nivel: 'bloqueado', motivo: 'é comprido demais; escreva um arquivo e rode o arquivo' };
  const semEscape = c.replaceAll('^', ''); // d^el é del para o cmd
  const semAspas = semEscape.replaceAll('"', ''); // e .e"nv" é .env
  for (const [re, motivo] of BLOQUEADO) if (re.test(c) || re.test(semEscape) || re.test(semAspas)) return { nivel: 'bloqueado', motivo };
  // eslint-disable-next-line no-control-regex -- \u0001 marca, abaixo, onde estava cada texto entre aspas
  if (/[\r\n\u0001]/.test(c)) return confirmar('usa aspas, quebras de linha ou ^ de um jeito que esconde o que ele faz');
  // o que está entre aspas é texto para o cmd (menos %VARIAVEL%): &, |, > e ^ só valem fora delas
  const textos: string[] = [];
  const fora = c.replace(/"[^"]*"/g, (t) => { textos.push(t); return `\u0001${textos.length - 1}\u0001`; });
  if (/["^]/.test(fora)) return confirmar('usa aspas, quebras de linha ou ^ de um jeito que esconde o que ele faz');
  if (/%[^%\s]+%|%\w+:[^%]*%/.test(c)) return confirmar('usa variáveis do Windows, que podem esconder o que ele faz');
  const semSaida = fora.replace(/[12]?>&[12]|[12]?>\s*nul(?=\s|$|[&|)])/gi, ''); // jogar a saída fora não grava nada
  if (semSaida.includes('>')) return confirmar('grava a saída do comando num arquivo');
  for (const parte of semSaida.split(/&&|\|\||[&|]/).map((p) => p.trim()).filter(Boolean)) {
    const motivo = riscoDaParte(parte, textos);
    if (motivo) return confirmar(motivo);
  }
  return { nivel: 'livre', motivo: '' };
}
// uma parte do comando (entre && e |), com cada texto entre aspas trocado por uma marca; vazio = pode rodar direto
function riscoDaParte(parte: string, textos: string[]): string {
  // eslint-disable-next-line no-control-regex -- a marca de classificarComando
  const inteira = parte.replace(/\u0001(\d+)\u0001/g, (_m, i: string) => textos[Number(i)] ?? '');
  if (!LIVRES.some((re) => re.test(inteira))) {
    return CONFIRMAR.find(([re]) => re.test(inteira.replaceAll('"', '')))?.[1] ?? 'não está entre os comandos que rodam direto (testar, compilar, conferir e ler)';
  }
  const solto = CODIGO_SOLTO.test(inteira);
  if (CODIGO_SEMPRE_PERGUNTA.test(inteira) || (solto && CODIGO_ARRISCADO.test(inteira))) return 'roda um código que mexe em arquivos, programas ou internet';
  const formato = NEM_ASSIM.find(([re]) => re.test(inteira));
  if (formato) return formato[1];
  if (/^(node|php|ruby|python3?|py)\b.*</i.test(parte)) return 'roda um código que chega de um arquivo';
  if (/^(echo|rem)\b/i.test(parte)) return ''; // só escreve na tela
  if (inteira.replaceAll('"', '').split(/[\s'=,;:<()]+/).some((p) => ARQUIVO_SECRETO.test(p))) return 'usa um arquivo que costuma ter senhas, chaves ou dados';
  // no código solto, o que está entre aspas é código (e já foi conferido), não caminho
  const caminhos = solto ? parte : inteira;
  if (FORA_DA_PASTA.some((re) => re.test(caminhos)) || (!USA_BARRA_COMO_OPCAO.test(parte) && /[\s"=]\/\w/.test(caminhos))) return 'usa um caminho de fora da pasta do projeto';
  if (!/^git\b/i.test(parte) && /~\d/.test(caminhos)) return 'usa um nome curto do Windows, que esconde qual é o arquivo';
  if (!SO_LISTA.test(parte) && CURINGA_AMPLO(caminhos)) return 'usa um * que pode incluir arquivos de senhas';
  return '';
}
/** O endereço pedido é o deste computador? Barra um site que aponta o próprio domínio para 127.0.0.1 (DNS rebinding). */
export const hostLocal = (host: unknown): boolean => /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(String(host ?? ''));
