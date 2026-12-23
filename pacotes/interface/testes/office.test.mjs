// Word, Excel e PowerPoint viram texto. O arquivo é entrada não confiável: ZIP que explode, XML malicioso, senha e extensão falsa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { zipSync, strToU8 } from 'fflate';
import { lerOffice, MAX_TEXTO } from '../src/office.ts';

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const rels = (...lista) => `<?xml version="1.0"?><Relationships>${lista.map(([id, tipo, alvo]) => `<Relationship Id="${id}" Type="${REL}/${tipo}" Target="${alvo}"/>`).join('')}</Relationships>`;
const zip = (partes) => zipSync(Object.fromEntries(Object.entries(partes).map(([n, t]) => [n, typeof t === 'string' ? strToU8(t) : t])), { level: 1 });
const word = (corpo, extra = {}) => zip({ '_rels/.rels': rels(['a', 'officeDocument', 'word/document.xml']), 'word/document.xml': `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${corpo}</w:body></w:document>`, ...extra });
const p = (t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
const excel = (linhas, { formatos = '', estilos = '', frases = '', pasta = '' } = {}) => zip({
  '_rels/.rels': rels(['a', 'officeDocument', '/xl/workbook.xml']),
  'xl/workbook.xml': `<workbook>${pasta}<sheets><sheet name="Notas &amp; faltas" sheetId="1" r:id="r1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': rels(['r1', 'worksheet', 'worksheets/folha.xml'], ['r2', 'styles', '/xl/styles.xml'], ['r3', 'sharedStrings', 'sharedStrings.xml']),
  'xl/styles.xml': `<styleSheet><numFmts>${formatos}</numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/>${estilos}</cellXfs></styleSheet>`,
  'xl/sharedStrings.xml': `<sst>${frases}</sst>`,
  'xl/worksheets/folha.xml': `<worksheet><sheetData>${linhas}</sheetData></worksheet>`,
});
const planilha = (...a) => lerOffice(excel(...a), 'a.xlsx').texto.split('\n').slice(1);

test('Word: parágrafos, tabela, tabulação, quebra, caixa de texto e notas, na ordem do documento', () => {
  const r = lerOffice(word(
    `<w:p><w:pPr><w:tabs><w:tab w:val="left"/></w:tabs></w:pPr><w:r><w:t xml:space="preserve">Olá &amp; </w:t><w:t>&#233;&#x21;</w:t><w:tab/><w:t>fim</w:t><w:br/><w:t>outra linha</w:t></w:r></w:p>`
    + `<w:tbl><w:tr><w:tc>${p('A1')}${p('mais')}</w:tc><w:tc>${p('B1')}</w:tc></w:tr><w:tr><w:tc>${p('A2')}</w:tc><w:tc><w:tbl><w:tr><w:tc>${p('x')}</w:tc><w:tc>${p('y')}</w:tc></w:tr></w:tbl></w:tc></w:tr></w:tbl>`
    + `<w:p><w:r><w:t>antes</w:t><mc:AlternateContent><mc:Choice><w:txbxContent>${p('na caixa')}</w:txbxContent></mc:Choice><mc:Fallback>${p('na caixa')}</mc:Fallback></mc:AlternateContent></w:r></w:p>`
    + `<w:moveFrom>${p('lugar antigo')}</w:moveFrom><w:p><w:del><w:r><w:delText>apagado</w:delText></w:r></w:del><w:r><w:t><![CDATA[1 < 2]]></w:t></w:r></w:p>`,
    { 'word/_rels/document.xml.rels': rels(['n', 'footnotes', 'footnotes.xml']), 'word/footnotes.xml': `<w:footnotes>${p('nota de rodapé')}</w:footnotes>` }), 'a.docx');
  assert.equal(r.texto, 'Olá & é!\tfim\noutra linha\nA1 mais | B1\nA2 | x | y\nantes\nna caixa\n1 < 2\n\nNotas:\nnota de rodapé');
  assert.equal(r.tipo, 'Word');
});

test('Excel: colunas no lugar, frases repetidas, booleano, erro, fórmula sem resultado e nome da planilha', () => {
  const bytes = excel(
    '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Bia</t></is></c><c r="B2"/><c r="C2"><v>8.1999999999999993</v></c><c r="D2" t="b"><v>1</v></c></row>'
    + '<row r="3"><c r="B3"><f>SUM(C1:C2)</f></c><c r="C3" t="e"><f>1/0</f><v>#DIV/0!</v></c><c t="str"><v>sem endereço</v></c></row><row r="9"><c r="A9"/></row>',
    { frases: '<si><t>Nome</t><rPh><t>leitura</t></rPh></si><si><r><t>No</t></r><r><t>ta</t></r></si>' });
  const r = lerOffice(bytes, 'a.xlsx');
  assert.equal(r.texto, '## Planilha: Notas & faltas\nNome |  | Nota\nBia |  | 8.2 | sim\n | =SUM(C1:C2) | #DIV/0! | sem endereço');
  assert.equal(r.tipo, 'Excel');
  assert.equal(r.partes, 1);
});

test('Excel: data e hora aparecem como data e hora, e número com letra no formato continua número', () => {
  const formatos = '<numFmt numFmtId="164" formatCode="[$-416]d\\ &quot;de&quot;\\ mmmm;@"/><numFmt numFmtId="165" formatCode="0.0&quot; dias&quot;"/><numFmt numFmtId="166" formatCode="[h]:mm"/><numFmt numFmtId="167" formatCode="[Red]#,##0"/>';
  const estilos = [14, 164, 165, 166, 20, 22, 167].map((n) => `<xf numFmtId="${n}"/>`).join('');
  const c = (s, v) => `<row><c s="${s}"><v>${v}</v></c></row>`;
  const linhas = c(1, 45292) + c(2, 45292) + c(3, 2.5) + c(4, 1.5) + c(5, 0.75) + c(6, 45292.5) + c(7, 45292) + c(1, 1) + c(1, -3) + c(1, 9e15);
  assert.deepEqual(planilha(linhas, { formatos, estilos }), ['2024-01-01', '2024-01-01', '2.5', '36:00', '18:00', '2024-01-01 12:00', '45292', '1900-01-01', '-3', '9000000000000000']);
  assert.deepEqual(planilha(c(1, 41763), { estilos, pasta: "<workbookPr date1904='1'/>" }), ['2018-05-05']);
});

test('PowerPoint: slides na ordem da apresentação, com tabela', () => {
  const r = lerOffice(zip({
    '_rels/.rels': rels(['a', 'officeDocument', 'ppt/presentation.xml']),
    'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="r9"/><p:sldId id="257" r:id="r1"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels': rels(['r1', 'slide', 'slides/slide1.xml'], ['r9', 'slide', 'slides/slide2.xml']),
    'ppt/slides/slide1.xml': '<p:sld><a:tbl><a:tr><a:tc><a:p><a:r><a:t>a</a:t></a:r></a:p></a:tc><a:tc><a:p><a:r><a:t>b</a:t></a:r></a:p></a:tc></a:tr></a:tbl></p:sld>',
    'ppt/slides/slide2.xml': '<p:sld><p:sp><a:p><a:r><a:t>Primeiro</a:t></a:r></a:p><a:p/></p:sp></p:sld>',
  }), 'a.pptx');
  assert.equal(r.texto, '## Slide 1\nPrimeiro\n\n## Slide 2\na | b');
  assert.equal(r.tipo, 'PowerPoint');
  assert.equal(r.partes, 2);
});

test('arquivo que não dá para ler: senha, formato antigo, só a extensão, vazio ou danificado', () => {
  const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Array(600).fill(0)]);
  assert.throws(() => lerOffice(ole, 'prova.docx'), /prova\.docx.*senha/);
  assert.throws(() => lerOffice(ole, 'prova.doc'), /formato antigo.*\.docx/);
  assert.throws(() => lerOffice(ole, 'PROVA.XLS'), /formato antigo.*\.xlsx/);
  assert.throws(() => lerOffice(ole, 'aula.ppt'), /formato antigo.*\.pptx/);
  assert.throws(() => lerOffice(strToU8('só um texto'), 'falso.docx'), /falso\.docx não é/);
  assert.throws(() => lerOffice(new Uint8Array(0), 'vazio.xlsx'), /vazio\.xlsx não é/);
  assert.throws(() => lerOffice(zip({ 'leia.txt': 'oi' }), 'outro.docx'), /outro\.docx não é/);
  assert.throws(() => lerOffice(word('<w:p/>'), 'branco.docx'), /branco\.docx não tem texto/);
  const inteiro = word(p('texto que some'));
  for (let n = 4; n < inteiro.length; n += 7) assert.throws(() => lerOffice(inteiro.subarray(0, n), 'cortado.docx'), (e) => e instanceof Error && !(e instanceof TypeError) && /cortado\.docx/.test(e.message), `cortado em ${n}`);
});

// troca, no índice do ZIP, o tamanho aberto que cada parte declara
const declarar = (bytes, tamanhoDe) => {
  const dv = new DataView(bytes.buffer, bytes.byteOffset), ler = new TextDecoder();
  for (let i = 0; i < bytes.length - 46; i++) {
    if (dv.getUint32(i, true) !== 0x02014b50) continue;
    const novo = tamanhoDe(ler.decode(bytes.subarray(i + 46, i + 46 + dv.getUint16(i + 28, true))));
    if (novo) dv.setUint32(i + 24, novo, true);
  }
  return bytes;
};
test('arquivo-bomba: o tamanho aberto tem limite, mesmo quando o ZIP mente sobre ele', () => {
  const MB = 1024 * 1024, deWord = (n) => n === 'word/document.xml';
  // letras que quase não comprimem: o fflate já recusa sozinho quem declara mais de 1032 vezes o tamanho comprimido
  const cheio = p(randomBytes(64 * 1024).toString('base64'));
  assert.throws(() => lerOffice(declarar(word(cheio), (n) => deWord(n) && 61 * MB), 'bomba.docx'), /bomba\.docx.*grande demais/);
  // partes que sozinhas passam também somam
  const slides = [0, 1, 2, 3, 4];
  assert.throws(() => lerOffice(declarar(zip({
    '_rels/.rels': rels(['a', 'officeDocument', 'ppt/presentation.xml']),
    'ppt/presentation.xml': `<p:presentation>${slides.map((i) => `<p:sldId r:id="r${i}"/>`).join('')}</p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels(...slides.map((i) => [`r${i}`, 'slide', `slides/s${i}.xml`])),
    ...Object.fromEntries(slides.map((i) => [`ppt/slides/s${i}.xml`, cheio])),
  }), (n) => n.startsWith('ppt/slides/') && 30 * MB), 'soma.pptx'), /soma\.pptx.*grande demais/);
  // 16 MB de verdade, mas o índice diz 100 bytes: nada além disso ocupa memória
  const mentira = declarar(word('', { 'word/document.xml': new Uint8Array(16 * MB).fill(32) }), (n) => deWord(n) && 100);
  assert.ok(mentira.length < 200_000, 'poucos KB que viram 16 MB');
  const antes = process.memoryUsage().arrayBuffers;
  assert.throws(() => lerOffice(mentira, 'mentira.docx'), /mentira\.docx/);
  assert.ok(process.memoryUsage().arrayBuffers - antes < 5 * MB);
});

test('XML malicioso: nada de entidades declaradas no arquivo, nem célula fora da planilha', () => {
  const dtd = '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "ha"><!ENTITY b "&a;&a;"><!ENTITY f SYSTEM "file:///c:/segredo.txt">]>';
  assert.throws(() => lerOffice(word('', { 'word/document.xml': `${dtd}<w:document><w:p><w:t>&b;&f;</w:t></w:p></w:document>` }), 'x.docx'), /x\.docx/);
  assert.equal(lerOffice(word(p('&f; &#xFFFFFFFF; &#0; ok')), 'x.docx').texto, '&f; &#xFFFFFFFF; &#0; ok');
  assert.deepEqual(planilha('<row><c r="ZZZZZZZ1"><v>1</v></c><c r="B1"><v>2</v></c></row>'), [' | 2']);
  // etiqueta sem fim, repetida: não pode demorar o quadrado do tamanho
  for (const lixo of ['<!--', '<![CDATA[', '<a b="', '<?x', '<w:t ', '<a b=\'"']) {
    const inicio = Date.now();
    try { lerOffice(word(lixo.repeat(200_000)), 'x.docx'); } catch (e) { assert.match(e.message, /x\.docx/); }
    assert.ok(Date.now() - inicio < 5000, lixo);
  }
});

test('texto enorme para no limite (o servidor corta e avisa), sem perder o começo', () => {
  const frase = `<w:p><w:r><w:t>${'a'.repeat(999)}</w:t></w:r></w:p>`.repeat(2000);
  const r = lerOffice(word(`<w:tbl><w:tr><w:tc>${frase}</w:tc></w:tr></w:tbl>`), 'livro.docx');
  assert.equal(r.texto.length, MAX_TEXTO);
  assert.ok(r.texto.startsWith('aaa'));
  // uma frase longa repetida em muitas células
  const linha = `<row>${'<c t="s"><v>0</v></c>'.repeat(5000)}</row>`;
  assert.equal(lerOffice(excel(linha.repeat(50), { frases: `<si><t>${'b'.repeat(500_000)}</t></si>` }), 'x.xlsx').texto.length, MAX_TEXTO);
});
