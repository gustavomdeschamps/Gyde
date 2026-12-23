// Execução isolada de código (Python via Pyodide e JavaScript) em Web Workers, mais o confete das comemorações.
// Usado pelo chat (botão Executar e Passo a passo).

const RUN_TIMEOUT_MS = 6000;
const CARGA_MAXIMA_MS = 90_000; // o Python vem da internet na primeira vez; passou disso, avisa em vez de esperar para sempre
const SEM_PYTHON = 'Não consegui carregar o Python. Ele precisa de internet na primeira vez: confira a conexão e tente de novo.';
export type Linguagem = 'python' | 'javascript';
export interface ResultadoExecucao { ok?: boolean; timeout?: boolean; error?: string; logs?: string[]; [k: string]: unknown }
export interface PedidoExecucao { mode: 'run' | 'check' | 'trace'; code: string; fn?: string; tests?: unknown[] }

export const RUNNABLE: Record<string, Linguagem> = { python: 'python', py: 'python', javascript: 'javascript', js: 'javascript' };

const workers: Partial<Record<Linguagem, { w: Worker; ready: Promise<void> }>> = {};
function getWorker(lang: Linguagem) {
  if (!workers[lang]) {
    const w = new Worker(`/runners/${lang === 'python' ? 'py' : 'js'}-worker.js`);
    workers[lang] = { w, ready: lang !== 'python' ? Promise.resolve() : new Promise<void>((res, falha) => {
      const desistir = () => { clearTimeout(prazo); w.terminate(); delete workers[lang]; falha(new Error(SEM_PYTHON)); }; // o próximo clique tenta do zero
      const prazo = setTimeout(desistir, CARGA_MAXIMA_MS);
      const onReady = (e: MessageEvent) => {
        if (e.data?.type === 'falhou') desistir();
        if (e.data?.type === 'ready') { clearTimeout(prazo); w.removeEventListener('message', onReady); w.removeEventListener('error', desistir); res(); }
      };
      w.addEventListener('message', onReady);
      w.addEventListener('error', desistir);
    }) };
  }
  return workers[lang]!;
}

export async function execute(lang: Linguagem, payload: PedidoExecucao, onLoading?: () => void): Promise<ResultadoExecucao> {
  const entry = getWorker(lang);
  let loaded = false;
  setTimeout(() => { if (!loaded) onLoading?.(); }, 150);
  try { await entry.ready; } catch (e) { return { ok: false, error: (e as Error).message, logs: [] }; } finally { loaded = true; }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      entry.w.terminate();
      delete workers[lang]; // o próximo uso cria um worker novo
      resolve({ ok: false, timeout: true, error: `Tempo esgotado (${RUN_TIMEOUT_MS / 1000}s). O código pode estar num laço infinito — confira a condição de parada.`, logs: [] });
    }, RUN_TIMEOUT_MS);
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === 'ready') return;
      clearTimeout(timer);
      entry.w.removeEventListener('message', onMsg);
      resolve(e.data);
    };
    entry.w.addEventListener('message', onMsg);
    entry.w.postMessage(payload);
  });
}

export function confetti(x = innerWidth / 2, y = innerHeight / 3) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#1e3a8a', '#2563eb', '#3b82f6', '#60a5fa', '#93c5fd', '#22c55e'];
  for (let i = 0; i < 46; i++) {
    const p = document.createElement('span');
    p.className = 'confetti';
    const angle = Math.random() * Math.PI * 2;
    const dist = 90 + Math.random() * 190;
    p.style.cssText = `left:${x}px;top:${y}px;background:${colors[i % colors.length]};--dx:${Math.cos(angle) * dist}px;--dy:${Math.sin(angle) * dist + 140}px;--rot:${Math.random() * 720 - 360}deg;animation-delay:${Math.random() * 80}ms`;
    document.body.append(p);
    setTimeout(() => p.remove(), 1300);
  }
}
