// Abertura: aparece só na primeira vez, termina sozinha, dá para pular e rever, e respeita movimento reduzido.
import { subirServidor, abrirNavegador, clienteApi, placar, espera as sleep } from './ajuda.mjs';

const { ok, fim } = placar();
const servidor = await subirServidor();
const BASE = servidor.base;
const conta = await clienteApi(BASE).criarConta({ nome: 'Lia' });
const nav = await abrirNavegador();
const ev = (e) => nav.avaliar(e).catch(() => undefined);
const TOCANDO = `document.querySelector('#intro')?.hidden === false`;
const ACABOU = `document.querySelector('#intro')?.hidden === true && !document.querySelector('.intro-logo')`;
const ENTRADA = `document.querySelector('#gate')?.hidden === false && /Entrar/.test(document.querySelector('#gate h1')?.textContent || '')`;
const pedidos = [];
const pedidosDaPagina = () => ev(`performance.getEntriesByType('resource').map((r) => new URL(r.name).pathname)`);
// quantas cores diferentes a cena tem agora (uma tela vazia tem uma só)
const cores = () => ev(`(() => { const c = document.querySelector('#introCena'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const s = new Set(); for (let i = 0; i < d.length; i += 4 * 997) s.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return s.size; })()`);
const primeiraVez = async () => { await ev(`(localStorage.removeItem('gyde-abertura'), 1)`); await nav.enviar('Page.reload'); return nav.esperar(TOCANDO, 15000); };
const tempoAte = async (condicao, ms) => { const t = Date.now(); return (await nav.esperar(condicao, ms)) ? Date.now() - t : Infinity; };

// primeira visita
await nav.enviar('Page.navigate', { url: `${BASE}/` });
ok('primeira visita: a abertura aparece', await nav.esperar(TOCANDO, 15000));
const inicio = Date.now();
await sleep(1500);
ok('a cena é desenhada na hora (canvas com várias cores)', (await cores()) > 12, `${await cores()} cores na amostra`);
ok('sem vídeo nem som na página', await ev(`document.querySelectorAll('video, audio').length === 0`));
ok('a tela de entrada já está pronta por trás', await nav.esperar(ENTRADA, 8000));
const voo = await nav.esperar(`document.querySelector('.intro.revelando') && document.querySelector('.intro-logo') && getComputedStyle(document.querySelector('#introCena')).visibility === 'hidden'`, 12000);
ok('o logo voa para o lugar sem deixar uma cópia para trás', voo);
const terminou = await nav.esperar(ACABOU, 15000), levou = Date.now() - inicio;
ok('termina sozinha, em poucos segundos', terminou && levou < 14000, `${(levou / 1000).toFixed(1)} s desde que apareceu`); // 6,8 s numa máquina livre; folga para o CI sem placa de vídeo
ok('o logo de verdade volta a aparecer e a entrada fica utilizável', await ev(`document.querySelector('#gate .gate-brand img').style.visibility === '' && ${ENTRADA}`));
ok('o cursor já está no e-mail', await nav.esperar(`document.activeElement?.name === 'email'`, 3000));
pedidos.push(...((await pedidosDaPagina()) ?? []));
ok('nenhum arquivo do vídeo antigo é pedido', pedidos.length > 0 && !pedidos.some((p) => /intro\.(mp4|json)/.test(p)), `${pedidos.length} arquivos carregados`);

// segunda visita
await nav.enviar('Page.reload'); await nav.esperar(ENTRADA, 15000);
ok('segunda visita: vai direto para a entrada', await ev(ACABOU));

// pular
ok('sem a marca, aparece de novo', await primeiraVez());
await sleep(700); await ev(`document.querySelector('.intro-pular').click()`);
const clique = await tempoAte(ACABOU, 4000);
ok('o botão Pular encerra na hora', clique < 1500 && await nav.esperar(ENTRADA, 8000), `${clique} ms`);
await primeiraVez(); await sleep(700);
await nav.enviar('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
await nav.enviar('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
const esc = await tempoAte(ACABOU, 4000);
ok('uma tecla também encerra', esc < 1500, `${esc} ms`);

// movimento reduzido: nada voa, só o logo parado por um instante
await nav.enviar('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await primeiraVez();
const parada = await ev(`(async () => { const foto = () => document.querySelector('#introCena').toDataURL().length + '|' + document.querySelector('#introCena').toDataURL().slice(-400); const a = foto(); await new Promise((r) => setTimeout(r, 500)); return a === foto() && !document.querySelector('.intro-logo'); })()`);
ok('movimento reduzido: a cena fica parada', parada === true);
ok('movimento reduzido: sai rápido', (await tempoAte(ACABOU, 4000)) < 2500);
await nav.enviar('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });

// rever pelas Configurações, já dentro da conta
await nav.entrar(BASE, conta);
await nav.ir(`${BASE}/?r=1#/`);
ok('dentro da conta, sem abertura', await nav.esperar(`document.querySelector('#gate').hidden`) && await ev(ACABOU));
await ev(`document.querySelector('#openSettings').click()`); await sleep(500);
await ev(`document.querySelector('#replayIntro').click()`);
ok('Configurações > Abertura > Ver de novo toca outra vez', await nav.esperar(TOCANDO, 4000));
ok('e devolve o app no fim', (await tempoAte(ACABOU, 15000)) < 14000 && await ev(`document.querySelector('#gate').hidden && document.querySelector('.empty-logo, .brand-mark').style.visibility === '' && !document.querySelector('dialog[open]')`));

ok('sem erros de JavaScript', nav.erros.length === 0, nav.erros.join(' | '));
await nav.fechar(); await servidor.parar();
process.exit(fim());
