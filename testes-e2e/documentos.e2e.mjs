// Conteúdo que não é só texto: fórmulas nas respostas. Tudo com o provedor de IA falso (ECO devolve o texto pedido).
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { subirServidor, abrirNavegador, clienteApi, placar } from './ajuda.mjs';
import { provedorFalso } from './provedor-falso.mjs';

const { ok, fim } = placar();
const ia = await provedorFalso();
const servidor = await subirServidor({ env: { FREELLMAPI_URL: ia.url, FREELLMAPI_KEY: 'freellmapi-teste-falsa-0000' } });
const api = clienteApi(servidor.base);
const conta = await api.criarConta({ nome: 'Clara Teste' });
const nav = await abrirNavegador();
const { avaliar, esperar } = nav;
const RESPONDENDO = `document.querySelector('#sendBtn').classList.contains('streaming')`;
const escrever = (texto) => avaliar(`(()=>{ const t = document.querySelector('#input'); t.focus(); t.value = ${JSON.stringify(texto)}; t.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
const mandar = () => avaliar(`document.querySelector('#composer').requestSubmit()`);
const respondeu = () => esperar(`!${RESPONDENDO} && document.querySelector('.msg.assistant .msg-actions') !== null`, 20_000);
// GYDE_CAPTURAS=pasta guarda fotos da tela nos dois temas, para olhar com calma
const fotografar = async (nome) => {
  if (!process.env.GYDE_CAPTURAS) return;
  for (const tema of ['light', 'dark']) {
    await avaliar(`document.documentElement.dataset.theme = '${tema}'; 1`); await esperar('false', 400);
    writeFileSync(path.join(process.env.GYDE_CAPTURAS, `${nome}-${tema}.png`), Buffer.from((await nav.enviar('Page.captureScreenshot')).result.data, 'base64'));
  }
  await avaliar(`document.documentElement.removeAttribute('data-theme'); 1`);
};
const baixouTemml = `performance.getEntriesByType('resource').some((r) => /\\/temml-/.test(r.name))`;
try {
  await nav.entrar(servidor.base, conta);
  await nav.ir(`${servidor.base}/?r=1#/`, 2500);

  // ---------- fórmulas ----------
  await escrever('ECO\nCusta R$ 10 ou R$ 20.');
  await mandar(); await respondeu();
  ok('resposta comum (com preço) não carrega o desenhista de fórmulas', await avaliar(`!${baixouTemml} && /R\\$ 10 ou R\\$ 20/.test(document.querySelector('.msg.assistant .md').textContent)`));
  await avaliar(`document.querySelector('#newChat').click()`);
  await esperar(`document.querySelectorAll('.msg').length === 0`);

  const FORMULAS = [
    'Bhaskara resolve $ax^2 + bx + c = 0$:', '', '$$', String.raw`x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`, '$$', '',
    String.raw`Reação: $\ce{2H2 + O2 -> 2H2O}$. Custa R$ 10 ou R$ 20. Errada: $\naoexiste{x}$. Código: ` + '`$x$`.', '',
    `$$${Array.from({ length: 60 }, (_, i) => i).join(' + ')}$$`,
  ].join('\n');
  // olha a resposta a cada quadro enquanto ela chega: não pode piscar erro
  await avaliar(`(()=>{ window.__piscou = 0; const olhar = () => { if (document.querySelector('.md merror, .md .temml-error')) window.__piscou++; requestAnimationFrame(olhar); }; olhar(); return 1; })()`);
  await escrever(`ECO\n${FORMULAS}`);
  await mandar(); await respondeu();
  ok('fórmulas viram desenho, no meio da frase e em destaque', await avaliar(`document.querySelectorAll('.msg.assistant .md math').length === 4 && document.querySelectorAll('.md .formula-bloco math').length === 2 && document.querySelector('.md .formula-bloco mfrac').getBoundingClientRect().height > 20`));
  ok('preço, código e fórmula errada aparecem como texto', await avaliar(`(()=>{ const t = document.querySelector('.msg.assistant .md').textContent; return t.includes('R$ 10 ou R$ 20') && t.includes('$\\\\naoexiste{x}$') && [...document.querySelectorAll('.md code')].some((c) => c.textContent === '$x$'); })()`));
  ok('nenhum erro piscou enquanto a resposta chegava', await avaliar(`window.__piscou === 0`));
  ok('fórmula larga rola dentro dela, sem alargar a página', await avaliar(`(()=>{ const b = [...document.querySelectorAll('.formula-bloco')].at(-1); return b.scrollWidth > b.clientWidth && document.documentElement.scrollWidth <= innerWidth; })()`));
  ok('a seta da reação tem área de pintura folgada (sem isso a ponta some)', await avaliar(`getComputedStyle(document.querySelector('.md mover > mo[stretchy="true"]')).boxShadow !== 'none'`));
  await avaliar(`window.__copiado = ''; navigator.clipboard.writeText = async (t) => { window.__copiado = t; }; window.__falado = ''; speechSynthesis.speak = (u) => { window.__falado = u.text; }; 1`);
  await avaliar(`document.querySelector('.msg.assistant [title="Copiar"]').click(); document.querySelector('.msg.assistant [title="Ouvir resposta"]').click(); 1`);
  ok('Copiar leva o texto original da resposta', await esperar(`window.__copiado.trim() === ${JSON.stringify(FORMULAS)}`, 3000));
  ok('Ouvir não lê comandos de LaTeX', await avaliar(`/fórmula na tela/.test(window.__falado) && !/\\\\|frac|\\{/.test(window.__falado)`));
  await fotografar('formulas');

  // conversa salva: quando as mensagens aparecem, as fórmulas já estão desenhadas (o texto não pula)
  const hash = await avaliar('location.hash');
  await nav.ir(`${servidor.base}/?r=2#/`, 1500);
  await avaliar(`(()=>{ window.__cru = null; new MutationObserver(() => { const md = document.querySelector('.msg.assistant .md'); if (md && window.__cru === null) window.__cru = md.querySelectorAll('math').length; }).observe(document.querySelector('#messages'), { childList: true, subtree: true }); location.hash = ${JSON.stringify(hash)}; return 1; })()`);
  ok('conversa salva já abre com as fórmulas desenhadas', await esperar(`window.__cru !== null`) && await avaliar(`window.__cru === 4`), String(await avaliar(`window.__cru`)));

  ok('sem erro de JavaScript', nav.erros.length === 0, nav.erros.join(' | ').slice(0, 300));
  ok('sem resposta fora do contrato', !servidor.foraDoContrato(), servidor.foraDoContrato() ?? '');
} catch (e) { ok('a suíte rodou até o fim', false, e.message); } finally {
  await nav.fechar(); await servidor.parar(); await ia.fechar();
}
process.exit(fim());
