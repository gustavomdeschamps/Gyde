// Movimento feito em JavaScript (transições do Svelte e Web Animations). A regra de "menos movimento" do style.css só
// alcança animação de CSS; aqui a duração já sai zerada quando a pessoa pediu isso, e o estado final aparece direto.
import { prefersReducedMotion } from 'svelte/motion';

/** Os mesmos tempos (ms) e a mesma curva do style.css: --t1, --t2, --t3 e --ease (um teste confere). */
export const TEMPOS = { t1: 140, t2: 220, t3: 380 };
export const SUAVE = 'cubic-bezier(.22, 1, .36, 1)';
export const tempo = (t: keyof typeof TEMPOS): number => (prefersReducedMotion.current ? 0 : TEMPOS[t]);

/** Entrada única de um elemento que acabou de nascer. Em CSS ela repetiria toda vez que a página voltasse a aparecer. */
export function surgir(el: Element, { y = 0, atraso = 0 }: { y?: number; atraso?: number } = {}): void {
  const duration = tempo('t2');
  if (duration) el.animate([{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }], { duration, delay: atraso, easing: SUAVE, fill: 'backwards' });
}
