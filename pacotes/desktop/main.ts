// App de desktop do Gyde (Electron): sobe o servidor do Gyde num processo separado, numa porta só deste computador
// (a 3210, ou outra livre se ela estiver ocupada), e abre a interface numa janela própria. Os dados e o .env ficam na
// pasta do usuário (%APPDATA%\Gyde), não na pasta do programa, então atualizar ou reinstalar não apaga nada.
// O que acontece ao abrir e fechar fica em %APPDATA%\Gyde\registros\gyde.log (sem chaves), para diagnosticar problemas.
import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell, utilityProcess, type UtilityProcess } from 'electron';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { prepararDePasta } from '../servidor/copia.ts';
import { apagarPastaDoGyde } from '../servidor/apagar-pasta.ts';
import path from 'node:path';

// testes apontam os dados para uma pasta temporária (GYDE_DESKTOP_DADOS), longe dos dados de verdade
if (process.env.GYDE_DESKTOP_DADOS) app.setPath('userData', path.resolve(process.env.GYDE_DESKTOP_DADOS));
const RAIZ = app.getAppPath(); // pasta do programa (ou o app.asar, no instalado)
const DADOS = app.getPath('userData');
const ICONE = path.join(RAIZ, 'pacotes', 'interface', 'public', 'icon-512.png');
const PASTA_REGISTROS = path.join(DADOS, 'registros');
const REGISTRO = path.join(PASTA_REGISTROS, 'gyde.log');

let servidor: UtilityProcess | null = null;
let janela: BrowserWindow | null = null;
let saindo = false;
let endereco = '';
// segredo desta abertura: só o processo principal conhece (a página não), e o servidor exige nas rotas do desktop
const SEGREDO = randomBytes(32).toString('hex');

// ---------- registro de diagnóstico ----------
const semSegredos = (t: string) => t.replace(/freellmapi-[A-Za-z0-9_-]+/g, 'freellmapi-[removida]').replace(/(TOKEN|KEY|SENHA|PASS)\w*=\S+/gi, '$1=[removido]');
function registrar(texto: string) {
  try {
    mkdirSync(PASTA_REGISTROS, { recursive: true });
    if (existsSync(REGISTRO) && statSync(REGISTRO).size > 2 * 1024 * 1024) renameSync(REGISTRO, path.join(PASTA_REGISTROS, 'gyde.anterior.log'));
    const linhas = semSegredos(texto).split(/\r?\n/).filter((l) => l.trim()).map((l) => `${new Date().toISOString()}  ${l}`);
    if (linhas.length) appendFileSync(REGISTRO, `${linhas.join('\n')}\n`);
  } catch { /* sem como gravar o registro: segue sem ele */ }
}

// porta só no 127.0.0.1. Prefere a 3210, que é onde as extensões do VS Code e do Chrome procuram o Gyde;
// se ela estiver ocupada (ex.: outro programa, ou o Gyde rodando pelo código), o sistema escolhe outra livre
const PORTA_PADRAO = 3210;
const tentarPorta = (porta: number) => new Promise<number | null>((ok) => {
  const s = createServer();
  s.once('error', () => ok(null));
  s.listen(porta, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => ok(port)); });
});
const escolherPorta = async () => (await tentarPorta(PORTA_PADRAO)) ?? (await tentarPorta(0))!;

async function subirServidor() {
  const porta = await escolherPorta();
  const pastaDados = path.join(DADOS, 'dados');
  mkdirSync(pastaDados, { recursive: true });
  registrar(`Gyde ${app.getVersion()} abrindo (Electron ${process.versions.electron}, ${process.platform}); porta ${porta}${porta === PORTA_PADRAO ? '' : ' (a 3210 estava ocupada)'}`);
  const saida: string[] = [];
  servidor = utilityProcess.fork(path.join(RAIZ, 'pacotes', 'servidor', 'server.ts'), [], {
    serviceName: 'Servidor do Gyde',
    stdio: 'pipe',
    env: { ...process.env, GYDE_DESKTOP: '1', GYDE_SEGREDO_DESKTOP: SEGREDO, PORT: String(porta), DATA_DIR: pastaDados, GYDE_ENV_FILE: path.join(DADOS, '.env') },
  });
  const guardar = (d: Buffer) => { saida.push(String(d)); if (saida.length > 60) saida.shift(); registrar(String(d)); };
  servidor.stdout?.on('data', guardar);
  servidor.stderr?.on('data', guardar);
  const este = servidor;
  // "Pedir à Forja" de uma extensão: o servidor pede para mostrar a janela (o rascunho aparece nela; nada roda sozinho)
  servidor.on('message', (m) => { if (m === 'mostrar-janela' && janela) { if (janela.isMinimized()) janela.restore(); janela.show(); janela.focus(); } });
  servidor.on('exit', (codigo) => {
    if (servidor === este) servidor = null;
    registrar(`servidor fechou (código ${codigo})${saindo ? ' ao sair' : ''}`);
    if (saindo || !janela) return;
    // o servidor caiu com o Gyde aberto: explica e oferece reabrir, em vez de deixar a janela parada
    const r = dialog.showMessageBoxSync(janela, {
      type: 'error', title: 'O Gyde parou', buttons: ['Reabrir o Gyde', 'Abrir o registro', 'Fechar'], defaultId: 0, cancelId: 2,
      message: 'O servidor do Gyde parou de funcionar.', detail: `${ultimas(saida)}\n\nSuas conversas e seu progresso estão salvos.`,
    });
    if (r === 1) shell.openPath(REGISTRO);
    if (r === 0) app.relaunch();
    saindo = true; app.quit();
  });
  endereco = `http://127.0.0.1:${porta}`;
  // espera responder (o primeiro início pode migrar o banco)
  for (let i = 0; i < 150; i++) {
    try { if ((await fetch(endereco, { signal: AbortSignal.timeout(1000) })).ok) { registrar(`servidor pronto em ${endereco}`); return; } } catch { /* ainda subindo */ }
    if (servidor !== este) throw new Error(`O servidor do Gyde fechou ao iniciar.\n\n${ultimas(saida)}`);
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`O servidor do Gyde não respondeu em 30 segundos.\n\n${ultimas(saida)}`);
}
const ultimas = (saida: string[]) => semSegredos(saida.join('')).trim().split(/\r?\n/).slice(-12).join('\n');

// a página é do próprio Gyde? (compara a origem inteira: "http://127.0.0.1:3210.site.com" começa igual, mas não é)
const ehLocal = (url: string) => { try { return Boolean(endereco) && new URL(url).origin === new URL(endereco!).origin; } catch { return false; } };

function criarJanela() {
  janela = new BrowserWindow({
    width: 1280, height: 840, minWidth: 380, minHeight: 520,
    title: 'Gyde', icon: ICONE, show: false, autoHideMenuBar: true, backgroundColor: '#0b1220',
    webPreferences: { preload: path.join(RAIZ, 'pacotes', 'desktop', 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true },
  });
  janela.once('ready-to-show', () => janela?.show());
  // links externos abrem no navegador padrão; o chat, a Forja e as Configurações ficam nesta janela
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) && !ehLocal(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  janela.webContents.on('will-navigate', (e, url) => {
    if (!ehLocal(url)) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); }
  });
  janela.webContents.on('render-process-gone', (_e, d) => registrar(`a janela caiu: ${d.reason}`));
  janela.on('closed', () => { janela = null; });
  // a janela aparece na hora com "Abrindo o Gyde…"; a interface entra quando o servidor responder
  janela.loadFile(path.join(RAIZ, 'pacotes', 'desktop', 'carregando.html'));
}

// seletor de pasta nativo para a Forja
ipcMain.handle('gyde:escolher-pasta', async (e) => {
  const dono = BrowserWindow.fromWebContents(e.sender);
  const opcoes = { title: 'Escolha a pasta do projeto', properties: ['openDirectory' as const] };
  const r = dono ? await dialog.showOpenDialog(dono, opcoes) : await dialog.showOpenDialog(opcoes);
  return r.canceled ? null : r.filePaths[0] ?? null;
});

// esqueceu a senha (modo pessoal, sem e-mail): a troca só acontece depois de confirmar numa janela nativa,
// então um script na página não consegue trocar a senha de ninguém sozinho
ipcMain.handle('gyde:redefinir-senha', async (e, email: unknown, senha: unknown) => {
  const dono = BrowserWindow.fromWebContents(e.sender);
  const conta = String(email ?? '').trim().slice(0, 254);
  const opcoes = { type: 'warning' as const, buttons: ['Trocar a senha', 'Cancelar'], defaultId: 1, cancelId: 1, title: 'Trocar senha',
    message: `Trocar a senha da conta ${conta} neste computador?`, detail: 'A conta sai de todos os lugares onde estava aberta e passa a entrar com a senha nova.' };
  const { response } = dono ? await dialog.showMessageBox(dono, opcoes) : await dialog.showMessageBox(opcoes);
  if (response !== 0) return { ok: false, cancelado: true };
  try {
    const r = await fetch(`${endereco}/api/auth/redefinir-local`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-gyde': '1', 'x-gyde-desktop': SEGREDO },
      body: JSON.stringify({ email: conta, password: String(senha ?? '') }),
    });
    const corpo = await r.json().catch(() => ({})) as { error?: string };
    return r.ok ? { ok: true } : { ok: false, erro: corpo.error || `Erro ${r.status}` };
  } catch { return { ok: false, erro: 'Não consegui falar com o servidor do Gyde.' }; }
});

// depois de restaurar uma cópia: o app reabre e o servidor aplica a cópia antes de abrir o banco
ipcMain.handle('gyde:reiniciar', () => { app.relaunch(); app.quit(); });

// abre a pasta dos registros (Configurações > Geral, para quem precisa mandar um diagnóstico)
ipcMain.handle('gyde:abrir-registros', () => { mkdirSync(PASTA_REGISTROS, { recursive: true }); return shell.openPath(PASTA_REGISTROS); });

// trazer os dados do Gyde que rodava pelo código (pasta data\ dele) para o app de desktop
ipcMain.handle('gyde:importar-dados', async (e) => {
  const dono = BrowserWindow.fromWebContents(e.sender);
  const escolha = { title: 'Escolha a pasta do projeto do Gyde antigo ou a pasta data dele', properties: ['openDirectory' as const] };
  const r = dono ? await dialog.showOpenDialog(dono, escolha) : await dialog.showOpenDialog(escolha);
  if (r.canceled || !r.filePaths[0]) return { ok: false, cancelado: true };
  const pasta = [path.join(r.filePaths[0], 'data'), r.filePaths[0]].find((p) => existsSync(path.join(p, 'chat.db')));
  if (!pasta) return { ok: false, erro: 'Não achei os dados do Gyde nessa pasta (procurei data\\chat.db e chat.db).' };
  let resumo;
  try { resumo = prepararDePasta(pasta, path.join(DADOS, 'dados')); } catch (err) { return { ok: false, erro: err instanceof Error ? err.message : String(err) }; }
  const confirmar = { type: 'question' as const, buttons: ['Importar e reabrir', 'Cancelar'], defaultId: 0, cancelId: 1, title: 'Importar dados do Gyde',
    message: `Importar ${resumo.contas} conta(s) e ${resumo.conversas} conversa(s)?`,
    detail: 'Os dados atuais deste app são trocados pelos importados (uma cópia deles fica guardada em copias-banco). O Gyde reabre sozinho.' };
  const { response } = dono ? await dialog.showMessageBox(dono, confirmar) : await dialog.showMessageBox(confirmar);
  if (response !== 0) { apagarPastaDoGyde(path.join(DADOS, 'dados', 'restaurar-pendente'), path.join(DADOS, 'dados'), /^restaurar-pendente$/); return { ok: false, cancelado: true }; }
  registrar(`importando dados de ${resumo.contas} conta(s) e ${resumo.conversas} conversa(s)`);
  app.relaunch(); app.quit();
  return { ok: true };
});

// atualização automática: procura uma versão nova publicada no GitHub. Sem versão publicada, não faz nada.
async function procurarAtualizacao() {
  if (!app.isPackaged) return;
  try {
    const { autoUpdater } = (await import('electron-updater')).default;
    autoUpdater.autoDownload = false;
    // teste automático da atualização (testes-e2e/instalacao.mjs): procura a versão nova num servidor LOCAL e instala
    // sem perguntar. Só vale com endereço 127.0.0.1/localhost; qualquer outro endereço é ignorado.
    // o endereço é interpretado de verdade: "http://localhost:1@outro.site/" passaria numa expressão, mas o servidor é outro
    const urlTeste = process.env.GYDE_TESTE_ATUALIZACAO_URL ?? '';
    let emTeste = false;
    try { const u = new URL(urlTeste); emTeste = u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname) && !u.username && !u.password; } catch { /* sem endereço de teste */ }
    if (emTeste) {
      autoUpdater.setFeedURL({ provider: 'generic', url: urlTeste });
      autoUpdater.on('update-available', (info) => { registrar(`atualização disponível (teste): ${info.version}`); autoUpdater.downloadUpdate(); });
      autoUpdater.on('update-downloaded', (info) => { registrar(`atualização baixada: ${info.version}`); setTimeout(() => autoUpdater.quitAndInstall(true, false), 500); });
      autoUpdater.on('error', (e) => registrar(`atualização: ${e.message}`));
      await autoUpdater.checkForUpdates();
      return;
    }
    autoUpdater.on('update-downloaded', (info) => registrar(`atualização baixada: ${info.version}; instala ao fechar`));
    autoUpdater.on('update-available', async (info) => {
      registrar(`atualização disponível: ${info.version}`);
      const { response } = await dialog.showMessageBox({ type: 'info', buttons: ['Baixar agora', 'Depois'], defaultId: 0, title: 'Atualização do Gyde', message: `Saiu a versão ${info.version} do Gyde. Quer baixar agora? Ela é instalada quando você fechar o Gyde. Suas conversas e seu progresso continuam.` });
      if (response === 0) autoUpdater.downloadUpdate();
    });
    autoUpdater.on('error', (e) => registrar(`atualização: ${e.message}`));
    await autoUpdater.checkForUpdates();
  } catch { /* sem internet ou sem versão publicada: segue sem atualizar */ }
}

async function iniciar() {
  for (;;) {
    try {
      await subirServidor();
      // não espera a página: um recarregamento no meio (ex.: sair da conta) cancela este carregamento sem ser um erro
      janela?.loadURL(endereco).catch((e: Error) => registrar(`carregamento da página interrompido: ${e.message}`));
      return true;
    } catch (e) {
      const motivo = e instanceof Error ? e.message : String(e);
      registrar(`não abriu: ${motivo}`);
      saindo = true; servidor?.kill(); servidor = null; saindo = false;
      const r = dialog.showMessageBoxSync({
        type: 'error', title: 'Não deu para abrir o Gyde', buttons: ['Tentar de novo', 'Abrir o registro', 'Fechar'], defaultId: 0, cancelId: 2,
        message: 'O Gyde não conseguiu iniciar.', detail: `${motivo}\n\nSe continuar, abra o registro e mande o conteúdo numa issue do Gyde no GitHub. Seus dados ficam em ${DADOS}.`,
      });
      if (r === 1) { await shell.openPath(REGISTRO); continue; }
      if (r === 2) return false;
    }
  }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  // abrir de novo pelo atalho só traz a janela que já está aberta (nada de segunda janela nem segundo servidor)
  app.on('second-instance', () => { if (janela) { if (janela.isMinimized()) janela.restore(); janela.focus(); } });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    // o Electron concede qualquer permissão por padrão: aqui só vale o que o Gyde usa, e só para a página local
    const PERMITIDAS = new Set(['clipboard-sanitized-write', 'fullscreen']);
    session.defaultSession.setPermissionRequestHandler((wc, permissao, responder) => responder(PERMITIDAS.has(permissao) && ehLocal(wc.getURL())));
    session.defaultSession.setPermissionCheckHandler((wc, permissao) => PERMITIDAS.has(permissao) && ehLocal(wc?.getURL() ?? ''));
    criarJanela();
    if (!(await iniciar())) { saindo = true; app.quit(); return; }
    procurarAtualizacao();
  });
  app.on('window-all-closed', () => app.quit());
  // Antes de fechar, pede ao servidor para encerrar o que o "Ao vivo" ligou (servidores dos projetos) e espera a
  // confirmação (no máximo 1,5 s). Matar o servidor direto deixaria esses processos rodando escondidos no Windows.
  let aoVivoEncerrado = false;
  app.on('before-quit', (e) => {
    if (servidor && !aoVivoEncerrado) {
      e.preventDefault();
      const s = servidor;
      const seguir = () => { if (aoVivoEncerrado) return; aoVivoEncerrado = true; app.quit(); };
      s.once('message', (m) => { if (m === 'ao-vivo-encerrado') seguir(); });
      try { s.postMessage('encerrar-ao-vivo'); } catch { seguir(); }
      setTimeout(seguir, 1500);
      return;
    }
    saindo = true; registrar('fechando'); servidor?.kill();
  });
}
