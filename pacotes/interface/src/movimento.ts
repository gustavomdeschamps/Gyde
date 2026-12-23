// Movimento feito em JavaScript (transições do Svelte e Web Animations). A regra de "menos movimento" do style.css só
// alcança animação de CSS; aqui a duração já sai zerada quando a pessoa pediu isso, e o estado final aparece direto.
import { tick } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import { scale } from 'svelte/transition';

/** Os mesmos tempos (ms) e a mesma curva do style.css: --t1, --t2, --t3 e --ease (um teste confere). */
export const TEMPOS = { t1: 140, t2: 220, t3: 380 };
export const SUAVE = 'cubic-bezier(.22, 1, .36, 1)';
export const tempo = (t: keyof typeof TEMPOS): number => (prefersReducedMotion.current ? 0 : TEMPOS[t]);

/** Entrada única de um elemento que acabou de nascer. Em CSS ela repetiria toda vez que a página voltasse a aparecer. */
export function surgir(el: Element, { y = 0, atraso = 0 }: { y?: number; atraso?: number } = {}): void {
  const duration = tempo('t2');
  if (duration) el.animate([{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }], { duration, delay: atraso, easing: SUAVE, fill: 'backwards' });
}

/** Menus, anexos e botões que aparecem: crescem de onde foram pedidos (transform-origin no CSS) e saem mais rápido do que entram. */
export const abre = (el: Element) => scale(el, { start: 0.92, duration: tempo('t1') });
export const fecha = (el: Element) => scale(el, { start: 0.95, duration: tempo('t1') * 0.7 });
/** Erro que acabou de acontecer: um tremor curto que vai parando. */
export const treme = (_el: Element) => ({ duration: tempo('t3'), css: (_t: number, u: number) => `transform: translateX(${Math.sin(u * 20) * u * 6}px)` });
/** Segura a janela na página enquanto o CSS faz a saída dela (.dialog, no style.css). */
export const saindo = (_el: Element) => ({ duration: tempo('t1') });

/** O destaque do item ativo (o ::before dele, por baixo do texto) sai do lugar do item anterior e desliza até o dele. */
export function deslizar(de: Element | null, para: Element | null): void {
  const duration = tempo('t2');
  if (!duration || !de || !para || de === para) return;
  const a = de.getBoundingClientRect(), b = para.getBoundingClientRect();
  if (!a.width || !b.width) return; // fora da tela (menu fechado no celular, aba que ainda não apareceu)
  para.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})` }, { transform: 'none' }], { duration, easing: SUAVE, pseudoElement: '::before' });
}

/** Numa caixa de abas: quando a aba muda, o destaque desliza. Uso: use:marcador={aba} */
export function marcador(caixa: Element, _aba: unknown) {
  const ativa = () => caixa.querySelector('[aria-selected="true"]');
  let antes = ativa();
  return { update() { tick().then(() => { const agora = ativa(); deslizar(antes, agora); antes = agora; }); } };
}
