// Markdown das respostas: código colorido com botões (Executar, Passo a passo, Copiar) e HTML sempre sanitizado.
import { icone as svgIcone, PENSANDO } from './icones.ts';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import hljs from '@highlightjs/cdn-assets/es/highlight.min.js';
import { execute, RUNNABLE, type Linguagem } from './runner.ts';
import { openTrace } from './passo-a-passo.ts';
import { copiarTexto, escaparHtml } from './util.ts';
import 'temml/dist/Temml-Local.css';
import { formulas, acompanharFormulas } from './formulas.ts';
import { comCitacoes, type PaginaCitada } from './citacoes.ts';

const icone = {
  play: svgIcone('play'),
  passos: svgIcone('list-checks'),
  copiar: svgIcone('copy'),
  quebrar: svgIcone('text-wrap'),
};

marked.setOptions({ gfm: true, breaks: false });
const renderer = new marked.Renderer();
renderer.code = ({ text, lang }) => {
  const linguagem = (lang || '').trim().split(/\s+/)[0]!.toLowerCase();
  const conhecida = linguagem && hljs.getLanguage(linguagem);
  const html = conhecida ? hljs.highlight(text, { language: linguagem, ignoreIllegals: true }).value : escaparHtml(text);
  const roda = RUNNABLE[linguagem];
  const acoes = [
    roda ? `<button type="button" class="run-code" data-lang="${roda}" title="Executar este código no navegador">${icone.play}Executar</button>` : '',
    roda === 'python' ? `<button type="button" class="trace-code" title="Ver a execução linha por linha">${icone.passos}Passo a passo</button>` : '',
    `<button type="button" class="wrap-code" aria-pressed="false" aria-label="Quebrar linhas longas" title="Quebrar linhas longas">${icone.quebrar}</button>`,
    `<button type="button" class="copy-code" data-label="1">${icone.copiar}Copiar</button>`,
  ].join('');
  return `<div class="code-block"><div class="code-head"><span>${escaparHtml(linguagem || 'código')}</span>
    <div class="code-actions">${acoes}</div></div>
    <pre><code class="hljs">${html}</code></pre></div>`;
};
renderer.link = ({ href, title, text }) =>
  `<a href="${escaparHtml(href || '')}" target="_blank" rel="noopener noreferrer"${title ? ` title="${escaparHtml(title)}"` : ''}>${text}</a>`;
// Imagem de fora carrega sozinha e conta para o site quem está lendo (e uma página pesquisada poderia pedir isso ao modelo):
// só aparecem as imagens do próprio Gyde; as outras viram link. HTML cru que escape daqui é barrado pelo img-src do servidor.
const imagemDaqui = (src: string) => { try { return src.startsWith('data:image/') || new URL(src, location.href).origin === location.origin; } catch { return false; } };
renderer.image = ({ href, title, text }) => {
  const src = href || '';
  if (imagemDaqui(src)) return `<img src="${escaparHtml(src)}" alt="${escaparHtml(text)}"${title ? ` title="${escaparHtml(title)}"` : ''}>`;
  return /^https?:\/\//i.test(src) ? `<a href="${escaparHtml(src)}" target="_blank" rel="noopener noreferrer">${escaparHtml(text || 'imagem')}</a>` : escaparHtml(text);
};
// HTML escrito na resposta fica sem atributos: com "style" ou com as classes do próprio Gyde, uma resposta (ou uma página
// pesquisada, por meio dela) poderia cobrir a tela ou imitar os botões. <br>, <sub>, <kbd> e outros continuam valendo.
renderer.html = ({ text }) => text.replace(/<([a-z][a-z0-9-]*)[^>]*>?/gi, '<$1>');
marked.use({ renderer }, formulas);
// o "form" do <mo> é do MathML (dá o espaço certo em volta do sinal); em qualquer outro elemento ele continua saindo
DOMPurify.addHook('uponSanitizeAttribute', (no, dado) => { if (dado.attrName === 'form' && no.localName === 'mo') dado.forceKeepAttr = true; });

/** fontes: as páginas da pesquisa, para os [1] do texto virarem links. */
export function renderMarkdown(texto: string, fontes: PaginaCitada[] = []): string {
  acompanharFormulas(texto);
  return DOMPurify.sanitize(marked.parse(comCitacoes(texto, fontes), { async: false }), { ADD_ATTR: ['target'], FORBID_TAGS: ['style', 'form'] });
}

// Executa o código de um bloco da resposta e mostra a saída logo abaixo dele.
async function executarBloco(botao: HTMLButtonElement) {
  const bloco = botao.closest('.code-block')!;
  const codigo = (bloco.querySelector('pre code') as HTMLElement).innerText;
  let saida = bloco.querySelector<HTMLElement>('.run-output');
  if (!saida) { saida = document.createElement('div'); saida.className = 'run-output'; bloco.append(saida); }
  const alvo = saida;
  alvo.innerHTML = `<span class="run-label">Saída</span><div class="loading-line">${PENSANDO}Executando…</div>`;
  botao.disabled = true;
  const r = await execute(botao.dataset.lang as Linguagem, { mode: 'run', code: codigo, fn: '__nenhuma__', tests: [] }, () => {
    const linha = alvo.querySelector('.loading-line');
    if (linha?.lastChild) linha.lastChild.textContent = 'Preparando o Python no navegador… (só demora na primeira vez)';
  });
  const linhas = (r.logs ?? []).map((l) => escaparHtml(l));
  if (r.error) linhas.push(`<span class="err">${escaparHtml(String(r.error))}</span>`);
  if (!linhas.length) linhas.push('<span class="ok">Rodou sem erros</span> (o código não imprimiu nada).');
  alvo.innerHTML = `<span class="run-label">Saída</span>${linhas.join('\n')}`;
  botao.disabled = false;
}

// Cliques dentro de uma resposta: botões dos blocos de código e imagens geradas. main.ts liga isto na página inteira,
// porque o mesmo Markdown aparece no chat, na Forja, nas Skills e no Comparar.
export function tratarCliqueNaResposta(e: MouseEvent): void {
  const alvo = e.target as Element;
  const copiar = alvo.closest<HTMLElement>('.copy-code');
  if (copiar) { copiarTexto((copiar.closest('.code-block')!.querySelector('code') as HTMLElement).innerText, copiar); return; }
  const rodar = alvo.closest<HTMLButtonElement>('.run-code');
  if (rodar) { executarBloco(rodar); return; }
  const passo = alvo.closest('.code-head .trace-code');
  if (passo) { openTrace((passo.closest('.code-block')!.querySelector('pre code') as HTMLElement).innerText); return; }
  const quebrar = alvo.closest('.wrap-code');
  if (quebrar) { quebrar.setAttribute('aria-pressed', String(quebrar.closest('.code-block')!.classList.toggle('quebrado'))); return; }
  const img = alvo.closest<HTMLImageElement>('.md img');
  if (img) window.open(img.src, '_blank', 'noopener');
}
