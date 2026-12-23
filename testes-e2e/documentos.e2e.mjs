// Conteúdo que não é só texto: fórmulas nas respostas e arquivos do Word, Excel e PowerPoint anexados. Tudo com o provedor de IA falso (ECO devolve o texto pedido).
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';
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

// arquivos mínimos do Office, montados aqui
const ligacoes = (...l) => `<Relationships>${l.map(([id, tipo, alvo]) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${tipo}" Target="${alvo}"/>`).join('')}</Relationships>`;
const zip = (partes) => Buffer.from(zipSync(Object.fromEntries(Object.entries(partes).map(([n, t]) => [n, strToU8(t)])))).toString('base64');
const DOCX = zip({ '_rels/.rels': ligacoes(['a', 'officeDocument', 'word/document.xml']), 'word/document.xml': '<w:document><w:body><w:p><w:r><w:t>Trabalho sobre o SOL-AMARELO</w:t></w:r></w:p></w:body></w:document>' });
const XLSX = zip({ '_rels/.rels': ligacoes(['a', 'officeDocument', 'xl/workbook.xml']), 'xl/workbook.xml': '<workbook><sheets><sheet name="Notas" sheetId="1" r:id="r1"/></sheets></workbook>', 'xl/_rels/workbook.xml.rels': ligacoes(['r1', 'worksheet', 'worksheets/a.xml']), 'xl/worksheets/a.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Bia</t></is></c><c r="C1"><v>9.5</v></c></row></sheetData></worksheet>' });
const PPTX = zip({ '_rels/.rels': ligacoes(['a', 'officeDocument', 'ppt/presentation.xml']), 'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="r1"/></p:sldIdLst></p:presentation>', 'ppt/_rels/presentation.xml.rels': ligacoes(['r1', 'slide', 'slides/slide1.xml']), 'ppt/slides/slide1.xml': '<p:sld><a:p><a:r><a:t>Aula de LUA-CHEIA</a:t></a:r></a:p></p:sld>' });
const ANTIGO = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]).toString('base64');
// entrega um arquivo como a pessoa faria: escolhendo, arrastando ou colando
const anexar = (nome, base64, jeito) => avaliar(`(()=>{ const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob('${base64}'), (c) => c.charCodeAt(0))], '${nome}'));
  if ('${jeito}' === 'escolher') { const i = document.querySelector('#fileInput'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); }
  else if ('${jeito}' === 'arrastar') document.querySelector('#composer').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  else document.querySelector('#input').dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt })); return 1; })()`);
const etiqueta = (nome, sub) => esperar(`[...document.querySelectorAll('#attachments .chip-name')].some((n) => n.textContent === '${nome}' && n.nextElementSibling.textContent === '${sub}')`);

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
  ok('fórmulas viram desenho, no meio da frase e em destaque', await esperar(`document.querySelectorAll('.msg.assistant .md math').length === 4 && document.querySelectorAll('.md .formula-bloco math').length === 2 && document.querySelector('.md .formula-bloco mfrac').getBoundingClientRect().height > 20`));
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

  // ---------- HTML escrito na resposta ----------
  await avaliar(`document.querySelector('#newChat').click()`);
  await esperar(`document.querySelectorAll('.msg').length === 0`);
  await escrever('ECO\nH<sub>2</sub>O e <span style="position:fixed;inset:0" id="input" class="gate">isca</span>\n\n<div class="gate" style="position:fixed;inset:0">tampa</div>\n\n<div class="gate" style="position:fixed" title="\n\n[x](https://exemplo.org)');
  await mandar(); await respondeu();
  ok('HTML da resposta não leva estilo, classe nem id: não cobre a tela nem imita o Gyde', await avaliar(`(()=>{ const md = document.querySelector('.msg.assistant .md'); return md.textContent.includes('isca') && md.textContent.includes('tampa') && !md.querySelector('[style], .gate, #input') && md.querySelector('sub').textContent === '2'; })()`));

  // ---------- Word, Excel e PowerPoint ----------
  await avaliar(`document.querySelector('#newChat').click()`);
  await esperar(`document.querySelectorAll('.msg').length === 0`);
  ok('o botão de escolher arquivo aceita Word, Excel e PowerPoint', await avaliar(`['.docx', '.xlsx', '.pptx', '.pdf'].every((e) => document.querySelector('#fileInput').accept.split(',').includes(e))`));
  await anexar('trabalho.docx', DOCX, 'escolher');
  ok('escolher um .docx: aparece como Word', await etiqueta('trabalho.docx', 'Word'));
  await anexar('notas.xlsx', XLSX, 'arrastar');
  ok('arrastar um .xlsx: aparece com a conta de planilhas', await etiqueta('notas.xlsx', 'Excel · 1 planilha'));
  await anexar('aula.pptx', PPTX, 'colar');
  ok('colar um .pptx: aparece com a conta de slides', await etiqueta('aula.pptx', 'PowerPoint · 1 slide'));
  await fotografar('office');
  const aviso = (texto) => esperar(`document.querySelector('#toast').textContent.includes(${JSON.stringify(texto)})`);
  await anexar('velho.doc', ANTIGO, 'escolher');
  ok('.doc antigo: explica como salvar no formato novo', await aviso('velho.doc está num formato antigo') && await avaliar(`/\\.docx/.test(document.querySelector('#toast').textContent)`));
  await anexar('trancado.xlsx', ANTIGO, 'escolher');
  ok('arquivo com senha: explica', await aviso('trancado.xlsx tem senha'));
  await anexar('falso.pptx', Buffer.from('só um texto').toString('base64'), 'escolher');
  ok('arquivo que só tem a extensão: explica', await aviso('falso.pptx não é um arquivo do'));
  ok('os recusados não ficam na mensagem', await esperar(`document.querySelectorAll('#attachments .chip-name').length === 3`));
  await escrever('O que dizem os arquivos?');
  await mandar(); await respondeu();
  const recebido = JSON.stringify(ia.pedidos);
  ok('a IA recebe o texto dos três arquivos', ['Trabalho sobre o SOL-AMARELO', '## Planilha: Notas', 'Bia |  | 9.5', '## Slide 1', 'Aula de LUA-CHEIA'].every((t) => recebido.includes(t)));

  ok('sem erro de JavaScript', nav.erros.length === 0, nav.erros.join(' | ').slice(0, 300));
  ok('sem resposta fora do contrato', !servidor.foraDoContrato(), servidor.foraDoContrato() ?? '');
} catch (e) { ok('a suíte rodou até o fim', false, e.message); } finally {
  await nav.fechar(); await servidor.parar(); await ia.fechar();
}
process.exit(fim());
