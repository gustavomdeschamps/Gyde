// Movimento da interface: cada animação termina no estado certo, só mexe em transform e opacity, para quando não há nada
// acontecendo, e não existe quando a pessoa pede menos movimento no sistema.
import { subirServidor, abrirNavegador, clienteApi, placar, espera } from './ajuda.mjs';
import { provedorFalso } from './provedor-falso.mjs';

const { ok, fim } = placar();
const ia = await provedorFalso();
const servidor = await subirServidor({ env: { FREELLMAPI_URL: ia.url, FREELLMAPI_KEY: 'freellmapi-teste-falsa-0000' } });
const api = clienteApi(servidor.base);
const conta = await api.criarConta({ nome: 'Clara Teste' });
const nav = await abrirNavegador();
const { avaliar, esperar } = nav;

// anota, a cada quadro, tudo o que estiver animando na página, e guarda os console.error (que não são exceções)
const VIGIA = `(() => {
  const original = console.error;
  console.error = (...a) => { sessionStorage.__erros = (sessionStorage.__erros ?? '') + a.map(String).join(' ') + ' | '; original(...a); };
  const v = window.__vigia = { propriedades: {}, transicoes: {}, rodando: {}, limpar() { v.propriedades = {}; v.transicoes = {}; v.rodando = {}; } };
  const olhar = () => {
    for (const a of document.getAnimations()) {
      const el = a.effect.target, onde = (el?.className?.baseVal ?? el?.className ?? '') || el?.tagName, nome = a.animationName ?? a.transitionProperty ?? 'js';
      if (a.transitionProperty) v.transicoes[a.transitionProperty] = onde;
      else for (const quadro of a.effect.getKeyframes()) for (const p of Object.keys(quadro)) if (!['offset', 'computedOffset', 'easing', 'composite'].includes(p)) v.propriedades[p] = nome + ' em ' + onde;
      if (a.playState === 'running' && a.effect.getComputedTiming().duration > 5) v.rodando[nome + ' em ' + onde] = 1;
    }
    requestAnimationFrame(olhar);
  };
  requestAnimationFrame(olhar);
  const buscar = window.fetch; // servidor lento de propósito, para ver a espera das Configurações
  window.fetch = async (u, x) => { if (sessionStorage.__lento && String(u).includes('/api/settings')) await new Promise((r) => setTimeout(r, 2500)); return buscar(u, x); };
})()`;
await nav.enviar('Page.addScriptToEvaluateOnNewDocument', { source: VIGIA });

const LEVES = ['transform', 'translate', 'scale', 'rotate', 'opacity', 'visibility', 'display', 'overlay'];
const EMPURRA = /^(width|height|top|left|right|bottom|margin|padding|border-.*width|font-size|line-height|grid|flex|gap|inset|max-|min-)/;
async function conferirLeveza(onde) {
  const { propriedades, transicoes } = await avaliar('({ propriedades: __vigia.propriedades, transicoes: __vigia.transicoes })');
  const pesadas = Object.entries(propriedades).filter(([p]) => !LEVES.includes(p)), empurram = Object.entries(transicoes).filter(([p]) => EMPURRA.test(p));
  ok(`${onde}: as animações só mexem em transform e opacity`, !pesadas.length && !empurram.length, JSON.stringify([...pesadas, ...empurram]));
}
// em repouso: nenhuma animação sem fim, e nada que a pessoa deveria ver ficou transparente
async function conferirRepouso(onde) {
  const paradas = await esperar(`document.getAnimations().every((a) => a.playState !== 'running')`, 3000);
  ok(`${onde}: em repouso nada continua animando`, paradas, paradas ? '' : JSON.stringify(await avaliar(`document.getAnimations().filter((a) => a.playState === 'running').map((a) => (a.animationName ?? a.transitionProperty ?? 'js') + ' em ' + a.effect.target?.className)`)));
  const sumidos = await avaliar(`[...document.querySelectorAll('h1, h2, h3, p, li, a, b, button, .bubble, .md, article, .conv, .tab')].filter((el) => {
    if (!el.checkVisibility() || el.matches(':disabled') || el.closest('.conv-menu-btn, .msg:not(:last-child) .msg-actions, .msg.user .msg-actions')) return false;
    for (let e = el; e; e = e.parentElement) if (Number(getComputedStyle(e).opacity) < 0.2) return true;
    return false;
  }).map((el) => el.className || el.tagName)`);
  ok(`${onde}: nada ficou invisível no fim`, sumidos.length === 0, sumidos.slice(0, 5).join(', '));
}

const digitar = (texto) => avaliar(`(()=>{ const t = document.querySelector('#input'); t.focus(); t.value = ${JSON.stringify(texto)}; t.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
const enviar = () => avaliar(`document.querySelector('#composer').requestSubmit()`);
const transmitindo = `document.querySelector('#sendBtn').classList.contains('streaming')`;
const menosMovimento = (ligado) => nav.enviar('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: ligado ? 'reduce' : 'no-preference' }] });
const texto = `document.querySelector('.msg.assistant .md')`;
const clicar = (sel, i = 0) => avaliar(`document.querySelectorAll(${JSON.stringify(sel)})[${i}].click()`);
// rodou (ou não) uma animação com este nome, neste elemento, desde o último __vigia.limpar()
const animou = (nome) => esperar(`Object.keys(__vigia.rodando).some((k) => ${nome}.test(k))`, 1500);
const criarConversa = async (titulo) => { const { id } = await (await api.pedir('POST', '/api/conversations', {})).json(); await api.pedir('PATCH', `/api/conversations/${id}`, { title: titulo }); return id; };
const anexar = (nome) => avaliar(`(()=>{ const i = document.querySelector('#fileInput'), d = new DataTransfer(); d.items.add(new File(['oi'], '${nome}', { type: 'text/plain' })); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
const titulos = `[...document.querySelectorAll('#convList .conv a')].map((a) => a.textContent).join('|')`;
const doMenu = async (i, rotulo) => { await clicar('#convList .conv-menu-btn', i); await esperar(`document.querySelector('.menu')`, 2000); await avaliar(`[...document.querySelectorAll('.menu button')].find((b) => b.textContent.includes('${rotulo}')).click()`); };

try {
  await nav.entrar(servidor.base, conta);
  await nav.ir(`${servidor.base}/?r=1#/`, 2500);

  // ---------- chat: pergunta enviada, espera, texto chegando, resposta pronta ----------
  await conferirRepouso('tela inicial');
  // o servidor "demora" um pouco, para dar tempo de ver a pergunta provisória e a espera
  await avaliar(`(()=>{ const o = window.fetch; window.fetch = async (u, x) => { if (/\\/messages$/.test(String(u))) await new Promise((r) => setTimeout(r, 700)); return o(u, x); }; return 1; })()`);
  await digitar('Escreva uma lista LONGA de linguagens.');
  await enviar();
  ok('enquanto espera, a trilha da marca acende ao lado do que está sendo feito', await esperar(`document.querySelector('.msg.assistant .status-line .pensando .luz') !== null && /Pensando/.test(document.querySelector('.msg.assistant .status-line').textContent)`, 3000));
  await avaliar(`document.querySelector('.msg.user').__mesmo = true`);
  ok('seta e parar trocam de lugar no mesmo botão', await esperar(`getComputedStyle(document.querySelector('#sendBtn .i-stop')).opacity === '1' && getComputedStyle(document.querySelector('#sendBtn .i-send')).opacity === '0'`, 2000));
  await esperar(`(${texto}?.querySelectorAll('li').length ?? 0) > 3`, 8000);
  ok('a pergunta confirmada continua sendo o mesmo elemento (não pisca)', await avaliar(`document.querySelector('.msg.user').__mesmo === true && !document.querySelector('.msg.user').dataset.id.startsWith('provisoria') && document.querySelectorAll('.msg.user').length === 1`));
  ok('chegou texto: a trilha da espera sai', await avaliar(`document.querySelector('.msg.assistant .pensando') === null`));

  // seleção e elementos do começo sobrevivem ao texto que continua chegando
  await avaliar(`(()=>{ const li = ${texto}.querySelector('li'); li.__mesmo = true; getSelection().selectAllChildren(li); return 1; })()`);
  await esperar(`${texto}.querySelectorAll('li').length > 30`, 8000);
  ok('o que já chegou não é recriado, e a seleção da pessoa continua', await avaliar(`${texto}.querySelector('li').__mesmo === true && /Linha comprida/.test(getSelection().toString())`), await avaliar('getSelection().toString()'));
  ok('a estrela marca o fim do texto, uma só', await avaliar(`document.querySelectorAll('.cursor').length === 1 && document.querySelector('.cursor') === [...${texto}.querySelectorAll('li')].at(-1)`));

  // subir solta a tela; voltar ao fim acompanha de novo
  const rolagem = `document.querySelector('#thread')`;
  await avaliar(`${rolagem}.scrollTop -= 60`); await espera(150);
  const parada = await avaliar(`${rolagem}.scrollTop`); await espera(500);
  ok('quem sobe um pouco não é puxado de volta pelo texto novo', await avaliar(`Math.abs(${rolagem}.scrollTop - ${parada}) < 2`), `${parada} e ${await avaliar(`${rolagem}.scrollTop`)}`);
  await avaliar(`${rolagem}.scrollTop = ${rolagem}.scrollHeight`); await espera(300);
  // subir logo depois de entrar texto, antes de o navegador avisar da rolagem (computador lento): também solta a tela
  const subiu = await avaliar(`new Promise((pronto) => { const r = ${rolagem}; let antes = r.scrollTop; r.addEventListener('scroll', () => { antes = r.scrollTop; });
    const o = new MutationObserver(() => { if (r.scrollTop - antes < 12) return; o.disconnect(); r.scrollTop -= 6; pronto(r.scrollTop); }); o.observe(r, { childList: true, subtree: true, characterData: true }); setTimeout(() => pronto(-1), 4000); })`);
  await espera(500);
  ok('subir no instante em que entra texto também solta a tela', subiu > 0 && await avaliar(`Math.abs(${rolagem}.scrollTop - ${subiu}) < 2 && ${transmitindo}`), `${subiu} e ${await avaliar(`${rolagem}.scrollTop`)}`);
  await avaliar(`${rolagem}.scrollTop = ${rolagem}.scrollHeight`); await espera(500);
  ok('de volta ao fim, a tela acompanha o texto', await avaliar(`${rolagem}.scrollHeight - ${rolagem}.scrollTop - ${rolagem}.clientHeight < 40`));
  await avaliar(`document.querySelector('#sendBtn').click()`); await esperar(`!${transmitindo}`, 8000);

  await digitar('Quanto é 2 + 2?'); await enviar();
  ok('resposta pronta: a estrela some e as ações aparecem', await esperar(`!${transmitindo} && document.querySelectorAll('.msg.assistant').length === 2 && document.querySelector('.cursor') === null && [...document.querySelectorAll('.msg.assistant:last-child .msg-actions > *')].every((b) => getComputedStyle(b).opacity === '1')`, 10_000));
  await conferirRepouso('depois da resposta');
  await conferirLeveza('chat');

  // ---------- navegação: página, destaque que desliza, conversa aberta e lista de conversas ----------
  await avaliar('__vigia.limpar()');
  await clicar('[data-nav="skills"]');
  ok('trocar de página: a tela entra e o destaque desliza até o item dela', await animou('/^rise em (sk-topo|tabs)/') && await animou('/^js em nav-item active/'));
  ok('o item certo fica destacado', await avaliar(`document.querySelectorAll('.nav-item.active').length === 1 && document.querySelector('.nav-item.active').dataset.nav === 'skills'`));
  await conferirRepouso('Skills');
  await clicar('.tab', 1);
  ok('trocar de aba: o destaque desliza e a aba certa fica ativa', await animou('/^js em tab active/') && await avaliar(`document.querySelector('.tab.active').textContent.startsWith('Instaladas')`));
  await conferirRepouso('aba das Skills');
  await conferirLeveza('páginas e abas');

  for (const nome of ['Terceira', 'Segunda', 'Primeira']) { await criarConversa(nome); await espera(15); }
  await nav.ir(`${servidor.base}/?r=3#/`, 1500);
  await esperar(`document.querySelectorAll('#convList .conv').length === 4`, 5000);
  await conferirRepouso('lista carregada');
  await avaliar('__vigia.limpar()');
  await doMenu(1, 'Excluir');
  ok('conversa apagada sai com movimento e as de baixo sobem', await animou('/^js em conv$/') && await esperar(`${titulos} === 'Primeira|Terceira|Conversa de teste'`, 3000), await avaliar(titulos));
  await conferirRepouso('depois de apagar');
  await doMenu(2, 'Fixar');
  ok('conversa fixada anda até o topo, no grupo dela', await esperar(`${titulos} === 'Conversa de teste|Primeira|Terceira' && document.querySelector('#convList > div').textContent.trim() === 'Fixadas'`, 3000), await avaliar(titulos));
  await conferirRepouso('depois de fixar');
  ok('no fim, as linhas estão inteiras, no lugar e sem sobra', await avaliar(`[...document.querySelectorAll('#convList > div')].every((l, i, todas) => { const c = getComputedStyle(l), r = l.getBoundingClientRect(); return c.transform === 'none' && c.opacity === '1' && c.position !== 'absolute' && (i === 0 || r.top >= todas[i - 1].getBoundingClientRect().bottom - 1); })`));
  await digitar('Quanto é 2 + 2?'); await enviar();
  ok('conversa nova entra na lista já com o título', await esperar(`document.querySelectorAll('#convList .conv').length === 4 && document.querySelector('#convList .conv.active a')?.textContent === 'Conversa de teste'`, 10_000));
  await conferirRepouso('conversa nova na lista');
  await conferirLeveza('lista de conversas');
  // a busca troca a lista de uma vez: nenhuma linha fica passeando enquanto a pessoa digita
  await avaliar('__vigia.limpar()');
  await avaliar(`(()=>{ const b = document.querySelector('#search'); b.value = 'Terceira'; b.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
  ok('buscar troca a lista de uma vez', await esperar(`${titulos} === 'Terceira'`, 3000) && !(await avaliar(`Object.keys(__vigia.rodando).some((k) => /^js em conv/.test(k))`)));

  // ---------- painéis: menu, anexos, janela, aviso e barra lateral no celular ----------
  await avaliar(`(()=>{ const b = document.querySelector('#search'); b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
  await esperar(`document.querySelectorAll('#convList .conv').length === 4`, 3000);
  await avaliar('__vigia.limpar()');
  await clicar('#convList .conv-menu-btn', 0);
  ok('menu abre com movimento', await animou('/^js em menu/'));
  await avaliar('document.body.click()');
  ok('menu fechado sai da página', await esperar(`document.querySelector('.menu') === null`, 1000));
  await anexar('um.txt'); await anexar('dois.txt');
  ok('anexos entram com movimento', await esperar(`document.querySelectorAll('.chip:not(.loading)').length === 2`, 3000) && await animou('/^js em chip/'));
  await conferirRepouso('anexos');
  await clicar('.chip-x', 0);
  ok('anexo tirado sai e o outro fica', await esperar(`document.querySelectorAll('.chip').length === 1 && document.querySelector('.chip').textContent.includes('dois.txt')`, 1500));
  await clicar('.chip-x', 0);
  ok('sem anexos, o campo volta ao tamanho dele', await esperar(`document.querySelectorAll('.chip').length === 0`, 1500));

  await clicar('#openSettings');
  ok('janela abre com movimento', await esperar(`document.querySelector('#settingsDialog').open`, 2000) && await animou('/^transform em dialog/'));
  await conferirRepouso('janela aberta');
  await avaliar(`[...document.querySelectorAll('#settingsDialog .btn')].find((b) => b.textContent.trim() === 'Restaurar').click()`);
  ok('aviso aparece por cima da janela aberta', await esperar(`document.querySelector('#toast').matches(':popover-open') && getComputedStyle(document.querySelector('#toast')).opacity === '1'`, 2000));
  await avaliar(`document.querySelector('#settingsDialog').close()`);
  ok('janela fecha com movimento e some de vez', await animou('/^overlay em dialog/') && await esperar(`getComputedStyle(document.querySelector('#settingsDialog')).display === 'none'`, 1000));
  ok('o aviso some sozinho', await esperar(`getComputedStyle(document.querySelector('#toast')).display === 'none'`, 4000));
  await conferirLeveza('painéis');

  await nav.enviar('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const barra = `document.querySelector('#sidebar')`;
  ok('celular: a barra fechada não aparece nem recebe o Tab', await esperar(`getComputedStyle(${barra}).visibility === 'hidden' && ${barra}.getBoundingClientRect().right <= 0`, 1500));
  await clicar('#openSidebar');
  ok('celular: a barra abre inteira', await esperar(`getComputedStyle(${barra}).visibility === 'visible' && ${barra}.getBoundingClientRect().left === 0`, 1500));
  await clicar('#scrim');
  ok('celular: tocar fora fecha e devolve o foco ao botão', await esperar(`getComputedStyle(${barra}).visibility === 'hidden' && document.activeElement.id === 'openSidebar'`, 1500));
  await conferirLeveza('barra no celular');
  await nav.enviar('Emulation.clearDeviceMetricsOverride');

  // ---------- tema ----------
  const tema = `document.documentElement.dataset.theme`;
  await avaliar('__vigia.limpar()');
  await clicar('#toggleTheme');
  ok('trocar o tema: a tela nova aparece suave e o botão passa a oferecer o outro', await esperar(`${tema} === 'dark' && document.querySelector('#themeLabel').textContent === 'Tema claro'`, 2000) && await animou('/^fade em HTML/'));
  await conferirRepouso('tema escuro');
  await conferirLeveza('troca de tema');
  await nav.ir(`${servidor.base}/?r=4#/`, 2000);
  ok('o tema escolhido continua depois de recarregar', await avaliar(`${tema} === 'dark' && localStorage.getItem('theme') === 'dark'`));

  // ---------- Configurações com o servidor lento: abrem na hora, mas não deixam editar por cima do que já estava salvo ----------
  await avaliar(`fetch('/api/settings', { method: 'PUT', headers: { 'x-gyde': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ about_user: 'Texto já salvo' }) }).then(() => { sessionStorage.__lento = '1'; })`);
  await clicar('#openSettings'); await clicar('[data-aba="ia"]');
  const sobre = `document.querySelector('[data-painel="ia"] textarea')`;
  ok('Configurações abrem sem esperar o servidor, e o campo ainda não aceita edição', await avaliar(`(()=>{ ${sobre}.focus(); return document.querySelector('#settingsDialog').open && document.activeElement !== ${sobre}; })()`));
  ok('quando os dados chegam, o texto salvo aparece e dá para editar', await esperar(`${sobre}.value === 'Texto já salvo' && (${sobre}.focus(), document.activeElement === ${sobre})`, 8000));
  await avaliar(`sessionStorage.removeItem('__lento'), document.querySelector('#settingsDialog').close(), 1`);

  // ---------- menos movimento: tudo direto no estado final ----------
  // aqui só se confere o estado final (prazo folgado para máquina carregada); quem prova que nada animou é o __vigia, no fim
  await menosMovimento(true);
  await nav.ir(`${servidor.base}/?r=2#/`, 2500);
  await avaliar('__vigia.limpar()');
  await digitar('Escreva uma lista LONGA de linguagens.'); await enviar();
  ok('menos movimento: a pergunta aparece inteira de uma vez', await esperar(`getComputedStyle(document.querySelector('.msg.user')).opacity === '1'`, 2000));
  await esperar(`(${texto}?.querySelectorAll('li').length ?? 0) > 10`, 8000);
  await avaliar(`document.querySelector('#sendBtn').click()`); await esperar(`!${transmitindo}`, 8000);
  await clicar('[data-nav="skills"]'); await esperar(`document.querySelector('.tab') !== null`, 3000);
  ok('menos movimento: a página troca inteira', await esperar(`getComputedStyle(document.querySelector('.sk-topo')).opacity === '1'`, 2000));
  await clicar('.tab', 2);
  await clicar('[data-nav="chat"]'); await espera(300);
  await clicar('#toggleTheme');
  ok('menos movimento: o tema troca na hora', await avaliar(`${tema} === 'light'`));
  await clicar('#convList .conv-menu-btn', 0); await esperar(`document.querySelector('.menu')`, 1000); await avaliar('document.body.click()');
  ok('menos movimento: o menu fechado some', await esperar(`document.querySelector('.menu') === null`, 2000));
  await anexar('um.txt'); await esperar(`document.querySelector('.chip:not(.loading)')`, 2000); await clicar('.chip-x', 0);
  await clicar('#openSettings'); await esperar(`document.querySelector('#settingsDialog').open`, 2000);
  ok('menos movimento: a janela aparece inteira de uma vez', await esperar(`getComputedStyle(document.querySelector('#settingsDialog')).opacity === '1' && getComputedStyle(document.querySelector('#settingsDialog'), '::backdrop').opacity === '1'`, 2000));
  await avaliar(`document.querySelector('#settingsDialog').close()`);
  await conferirRepouso('menos movimento');
  const rodou = await avaliar('__vigia.rodando');
  ok('menos movimento: nenhuma animação rodou', Object.keys(rodou).length === 0, JSON.stringify(rodou));
  await menosMovimento(false);

  ok('sem erro de JavaScript', nav.erros.length === 0, nav.erros.slice(0, 3).join(' | '));
  const console_ = await avaliar(`sessionStorage.__erros ?? ''`);
  ok('nenhum erro no console', console_ === '', console_.slice(0, 300));
  ok('sem resposta fora do contrato', !servidor.foraDoContrato(), servidor.foraDoContrato() ?? '');
} finally { await nav.fechar(); await servidor.parar(); await ia.fechar(); }
process.exit(fim());
