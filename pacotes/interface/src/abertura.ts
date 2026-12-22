// Abertura do Gyde: poucos segundos, desenhada na hora (abertura-cena.ts). Aparece só na primeira vez neste navegador
// (fica marcado no localStorage) e dá para rever em Configurações > Geral. Um clique ou uma tecla pula.
// No fim, o logo da cena vira o logo de verdade e voa até o lugar dele, enquanto a tela real aparece por trás num
// círculo que se abre a partir do logo. preparar() monta essa tela antes de a cena começar.
import { DURACAO, MARCA_ENTRA, desenhar, logoNoFim } from './abertura-cena.ts';

const $ = <T extends Element = HTMLElement>(sel: string): T => document.querySelector(sel) as T;
const CHAVE = 'gyde-abertura';
const PARADO = 1300; // com movimento reduzido: só o logo e o nome, por este tempo
const PIXELS = 3_700_000; // teto do canvas (2560 x 1440): em tela 4K ele é ampliado, para não pesar

export const aberturaJaVista = (): boolean => { try { return localStorage.getItem(CHAVE) === '1'; } catch { return false; } };
// marca logo que começa: atualizar no meio ou pular não faz a abertura voltar
const marcarVista = (): void => { try { localStorage.setItem(CHAVE, '1'); } catch { /* sem armazenamento: aparece de novo na próxima vez */ } };

function visivel(el: Element | null): DOMRect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 4 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight ? r : null;
}
const quadro = (): Promise<number> => new Promise((r) => { requestAnimationFrame(r); });

// o logo voa do último quadro da cena até o lugar dele na tela real, que aparece num círculo em volta
async function passagem(caixa: HTMLElement): Promise<void> {
  const de = logoNoFim({ largura: innerWidth, altura: innerHeight });
  const alvoEl = [document.querySelector('#gate:not([hidden]) .gate-brand img'), $('.empty-logo'), $('.brand-mark')].find((el) => visivel(el)) as HTMLElement | undefined;
  const logo = document.createElement('img');
  logo.src = '/logo.svg'; logo.alt = ''; logo.className = 'intro-logo';
  Object.assign(logo.style, { left: `${de.x}px`, top: `${de.y}px`, width: `${de.lado}px`, height: `${de.lado}px` });
  document.body.append(logo);
  caixa.style.setProperty('--mx', `${de.x + de.lado / 2}px`); caixa.style.setProperty('--my', `${de.y + de.lado / 2}px`);
  try {
    await logo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, fill: 'forwards' }).finished;
    caixa.classList.add('revelando'); // some o desenho (o logo de verdade já está em cima dele), o nome e o botão
    caixa.animate([{ '--r': '0px' }, { '--r': `${Math.hypot(innerWidth, innerHeight)}px` }] as unknown as Keyframe[], { duration: 1000, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' });
    const alvo = visivel(alvoEl ?? null);
    if (alvoEl && alvo) {
      alvoEl.style.visibility = 'hidden';
      const voo = `translate(${alvo.left - de.x}px, ${alvo.top - de.y}px) scale(${alvo.width / de.lado})`;
      await logo.animate([{ transform: 'none' }, { transform: voo }], { duration: 950, delay: 80, easing: 'cubic-bezier(.22,.8,.2,1)', fill: 'forwards' }).finished;
    } else await logo.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.85)' }], { duration: 600, delay: 250, easing: 'ease-out', fill: 'forwards' }).finished;
  } finally {
    if (alvoEl) alvoEl.style.visibility = '';
    logo.remove();
  }
}

export async function tocarAbertura({ preparar = () => {} }: { preparar?: () => void } = {}): Promise<void> {
  marcarVista();
  const caixa = $('#intro'), tela = $<HTMLCanvasElement>('#introCena'), marca = $('#introMarca');
  if (!caixa.hidden) return; // já está tocando
  const ctx = tela.getContext('2d');
  const reduzir = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fonte = getComputedStyle(document.documentElement).getPropertyValue('--font-display') || 'sans-serif';
  const pintar = (t: number): void => {
    const largura = innerWidth, altura = innerHeight, escala = Math.min(devicePixelRatio || 1, 2, Math.sqrt(PIXELS / (largura * altura)));
    const w = Math.round(largura * escala), h = Math.round(altura * escala);
    if (tela.width !== w || tela.height !== h) { tela.width = w; tela.height = h; }
    const fim = logoNoFim({ largura, altura });
    marca.style.top = `${fim.y + fim.lado}px`;
    if (!ctx) return;
    ctx.setTransform(w / largura, 0, 0, h / altura, 0, 0);
    desenhar(ctx, t, { largura, altura }, fonte);
  };
  let pulou = false;
  const pular = (): void => { pulou = true; };
  const tecla = (e: KeyboardEvent): void => { if (!['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) pular(); };
  pintar(reduzir ? DURACAO : 0);
  marca.classList.toggle('on', reduzir);
  caixa.hidden = false;
  caixa.addEventListener('click', pular);
  document.addEventListener('keydown', tecla);
  try {
    preparar();
    await quadro(); await quadro(); // a montagem da tela real acontece aqui, com a cena ainda parada
    let t = 0, antes = performance.now();
    while (!pulou && t < (reduzir ? PARADO : DURACAO)) {
      const agora = await quadro();
      t += Math.min(50, Math.max(0, agora - antes)); antes = agora; // um engasgo atrasa a cena, em vez de cortar um pedaço dela
      if (reduzir) continue;
      pintar(t);
      marca.classList.toggle('on', t >= MARCA_ENTRA);
    }
    if (pulou || reduzir) { caixa.classList.add('closing'); await new Promise((r) => { setTimeout(r, 260); }); }
    else await passagem(caixa);
  } finally {
    caixa.removeEventListener('click', pular);
    document.removeEventListener('keydown', tecla);
    caixa.getAnimations().forEach((a) => a.cancel());
    caixa.hidden = true; caixa.classList.remove('revelando', 'closing'); marca.classList.remove('on');
  }
}
