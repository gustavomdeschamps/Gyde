// Word (.docx), Excel (.xlsx) e PowerPoint (.pptx) viram texto. São um ZIP com XML dentro, então basta o fflate, que já está
// no app. O arquivo pode ter vindo de qualquer lugar: tudo aqui tem limite, e o XML é lido sem DTD nem entidades do arquivo.
import { unzipSync, strFromU8 } from 'fflate';
import { dataDoExcel } from './office-data.ts';

export interface TextoDoOffice { tipo: 'Word' | 'Excel' | 'PowerPoint'; texto: string; partes: number }

export const MAX_TEXTO = 400_000; // o servidor guarda menos que isto de cada anexo, e avisa que cortou
const MAX_PARTE = 60 * 1024 * 1024; // tamanho já aberto de um XML; acima disso, é arquivo-bomba ou grande demais para ler aqui
const MAX_ABERTO = 120 * 1024 * 1024; // a soma de tudo o que foi aberto
const MAX_CELULA = 32_767; // este e o de baixo são os limites do próprio Excel
const MAX_COLUNA = 16_384;

/** Erro que já traz a frase para mostrar à pessoa. */
class Aviso extends Error {}

// ---------- XML ----------
type Pedaco = ['abre' | 'fecha' | 'texto', string, string];
const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const semEntidades = (t: string): string => (t.includes('&') ? t.replace(/&(?:#x([\da-f]{1,8})|#(\d{1,8})|(\w{2,4}));/gi, (tudo: string, hex?: string, dec?: string, nome?: string) => {
  if (nome) return ENTIDADES[nome] ?? tudo;
  const codigo = hex ? parseInt(hex, 16) : Number(dec);
  return codigo > 0 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : tudo;
}) : t);
const semPrefixo = (nome: string): string => nome.slice(nome.indexOf(':') + 1);

// onde a etiqueta termina: um ">" dentro de aspas não conta
function fimDaEtiqueta(xml: string, de: number): number {
  const marca = /[>"']/g;
  marca.lastIndex = de;
  for (let m = marca.exec(xml); m; m = marca.exec(xml)) {
    if (m[0] === '>') return m.index;
    const fecha = xml.indexOf(m[0], m.index + 1);
    if (fecha < 0) return -1;
    marca.lastIndex = fecha + 1;
  }
  return -1;
}
// Lê do começo ao fim, uma vez só e sem montar árvore. Etiqueta que não termina encerra a leitura.
function* ler(xml: string): Generator<Pedaco> {
  const depoisDe = (fim: string, de: number) => { const i = xml.indexOf(fim, de); return i < 0 ? xml.length : i + fim.length; };
  for (let i = 0; i < xml.length;) {
    const abre = xml.indexOf('<', i);
    if (abre !== i) yield ['texto', semEntidades(xml.slice(i, abre < 0 ? xml.length : abre)), ''];
    if (abre < 0) return;
    if (xml.startsWith('<![CDATA[', abre)) { i = depoisDe(']]>', abre); yield ['texto', xml.slice(abre + 9, i - 3), '']; continue; }
    if (xml.startsWith('<!--', abre)) { i = depoisDe('-->', abre); continue; }
    if (xml.startsWith('<?', abre)) { i = depoisDe('?>', abre); continue; }
    if (xml[abre + 1] === '!') throw new Error('DTD, que o formato do Office não permite');
    const fim = fimDaEtiqueta(xml, abre);
    if (fim < 0) return;
    const fecha = xml[abre + 1] === '/', sozinha = xml[fim - 1] === '/';
    const dentro = xml.slice(abre + (fecha ? 2 : 1), sozinha ? fim - 1 : fim), espaco = dentro.search(/\s/);
    const nome = semPrefixo(espaco < 0 ? dentro : dentro.slice(0, espaco));
    if (!fecha) yield ['abre', nome, espaco < 0 ? '' : dentro.slice(espaco)];
    if (fecha || sozinha) yield ['fecha', nome, ''];
    i = fim + 1;
  }
}
/** Valor de um atributo, com qualquer prefixo; ":id" só aceita com prefixo (o slide tem "id" e "r:id"). */
function atributo(atributos: string, nome: string): string | undefined {
  for (const m of atributos.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    if (nome.startsWith(':') ? m[1]!.endsWith(nome) : semPrefixo(m[1]!) === nome) return semEntidades(m[2] ?? m[3] ?? '');
  }
  return undefined;
}

// ---------- partes do arquivo ----------
interface Ligacao { tipo: string; parte: string }
interface Pacote { xml: (parte: string) => string; ligacoes: (parte: string) => Map<string, Ligacao> }

function abrirPacote(bytes: Uint8Array, nome: string): Pacote {
  let aberto = 0;
  const xml = (parte: string): string => {
    const z = unzipSync(bytes, { filter: (f) => {
      if (f.name !== parte) return false;
      aberto += f.originalSize; // o fflate só reserva e preenche o tamanho declarado aqui, mesmo se o conteúdo for maior
      if (f.originalSize > MAX_PARTE || aberto > MAX_ABERTO) throw new Aviso(`${nome} fica grande demais depois de aberto. Divida em arquivos menores e anexe de novo.`);
      return true;
    } });
    return z[parte] ? strFromU8(z[parte]) : '';
  };
  const ligacoes = (parte: string): Map<string, Ligacao> => {
    const pasta = parte.slice(0, parte.lastIndexOf('/') + 1), mapa = new Map<string, Ligacao>();
    for (const [o, n, a] of ler(xml(`${pasta}_rels/${parte.slice(pasta.length)}.rels`))) {
      if (o !== 'abre' || n !== 'Relationship') continue;
      // o endereço é relativo à pasta da parte, ou começa com "/"; nada é buscado na internet
      const alvo = new URL(atributo(a, 'Target') ?? '', `http://arquivo/${pasta}`).pathname.slice(1);
      mapa.set(atributo(a, 'Id') ?? '', { tipo: (atributo(a, 'Type') ?? '').split('/').pop()!, parte: decodeURIComponent(alvo) });
    }
    return mapa;
  };
  return { xml, ligacoes };
}
const doTipo = (ligacoes: Map<string, Ligacao>, tipo: string): string | undefined => [...ligacoes.values()].find((l) => l.tipo === tipo)?.parte;

// ---------- Word e PowerPoint ----------
// a cópia para programas antigos, o lugar de onde o texto saiu e as paradas de tabulação não são texto do documento
const IGNORAR = new Set(['Fallback', 'moveFrom', 'pPr']);
const VIRA_TEXTO: Record<string, string> = { tab: '\t', br: '\n', cr: '\n', noBreakHyphen: '-' };

/** Parágrafos e tabelas na ordem do documento; cada linha de tabela vira uma linha com " | " entre as células. */
function linhasDe(xml: string, limite: number): string[] {
  const linhas: string[] = [], pilha: string[][] = []; // na pilha: linha da tabela, célula, linha da tabela de dentro...
  let paragrafo = '', noTexto = false, ignorando = '', fundo = 0, total = 0;
  const guardar = (t: string) => { (pilha.at(-1) ?? linhas).push(t); };
  const fecharParagrafo = () => {
    if (paragrafo.trim()) guardar(pilha.length ? paragrafo.trim().replaceAll('\n', ' ') : paragrafo.trimEnd());
    paragrafo = '';
  };
  const fecharNivel = () => { const nivel = pilha.pop(); if (nivel) guardar(nivel.join(pilha.length % 2 ? ' ' : ' | ')); };
  for (const [o, n] of ler(xml)) {
    if (ignorando) {
      if (o !== 'texto' && n === ignorando) fundo += o === 'abre' ? 1 : -1;
      if (!fundo) ignorando = '';
    } else if (o === 'texto') {
      if (!noTexto) continue;
      paragrafo += n; total += n.length;
      if (total > limite) break;
    } else if (o === 'abre' && IGNORAR.has(n)) { ignorando = n; fundo = 1; }
    else if (n === 't') noTexto = o === 'abre';
    else if (n === 'p' || n === 'tbl') fecharParagrafo();
    else if (n === 'tr' || n === 'tc') { fecharParagrafo(); if (o === 'abre') pilha.push([]); else fecharNivel(); }
    else if (o === 'abre' && Object.hasOwn(VIRA_TEXTO, n)) paragrafo += VIRA_TEXTO[n];
  }
  fecharParagrafo();
  while (pilha.length) fecharNivel(); // parou no meio de uma tabela
  return linhas;
}

function lerWord(pacote: Pacote, principal: string, xml: string): TextoDoOffice {
  const ligacoes = pacote.ligacoes(principal), linhas = linhasDe(xml, MAX_TEXTO);
  const notas = ['footnotes', 'endnotes'].flatMap((tipo) => { const parte = doTipo(ligacoes, tipo); return parte ? linhasDe(pacote.xml(parte), MAX_TEXTO) : []; });
  return { tipo: 'Word', texto: linhas.join('\n') + (notas.length ? `\n\nNotas:\n${notas.join('\n')}` : ''), partes: 1 };
}

/** Junta slides ou planilhas, cada um com o seu título, até chegar ao limite de texto. */
class Secoes {
  private secoes: string[] = [];
  private total = 0;
  private temTexto = false;
  juntar(titulo: string, linhas: (sobra: number) => string[]): void {
    const conteudo = this.total < MAX_TEXTO ? linhas(MAX_TEXTO - this.total) : [];
    this.temTexto ||= conteudo.length > 0;
    const secao = [titulo, ...conteudo].join('\n');
    this.secoes.push(secao); this.total += secao.length;
  }
  pronto(tipo: TextoDoOffice['tipo']): TextoDoOffice { return { tipo, texto: this.temTexto ? this.secoes.join('\n\n') : '', partes: this.secoes.length }; }
}

function lerPowerPoint(pacote: Pacote, principal: string, xml: string): TextoDoOffice {
  const ligacoes = pacote.ligacoes(principal), secoes = new Secoes();
  let numero = 0;
  for (const [o, n, a] of ler(xml)) {
    if (o !== 'abre' || n !== 'sldId') continue;
    const parte = ligacoes.get(atributo(a, ':id') ?? '')?.parte;
    secoes.juntar(`## Slide ${++numero}`, (sobra) => (parte ? linhasDe(pacote.xml(parte), sobra) : []));
  }
  return secoes.pronto('PowerPoint');
}

// ---------- Excel ----------
/** Os textos ficam numa lista só, e as células apontam para ela. A leitura fonética (rPh, do japonês) não entra. */
function lerFrases(xml: string): string[] {
  const frases: string[] = [];
  let frase = '', noTexto = false, fonetica = false;
  for (const [o, n] of ler(xml)) {
    if (o === 'texto') { if (noTexto && !fonetica) frase += n; }
    else if (n === 't') noTexto = o === 'abre';
    else if (n === 'rPh') fonetica = o === 'abre';
    else if (n === 'si') { if (o === 'fecha') frases.push(frase.slice(0, MAX_CELULA)); frase = ''; }
  }
  return frases;
}
/** O formato de número de cada estilo de célula: o código escrito no arquivo ou o número de um formato pronto do Excel. */
function lerFormatos(xml: string): string[] {
  const codigos = new Map<string, string>(), estilos: string[] = [];
  let nasCelulas = false;
  for (const [o, n, a] of ler(xml)) {
    if (n === 'cellXfs') nasCelulas = o === 'abre';
    if (o !== 'abre' || (n !== 'numFmt' && n !== 'xf')) continue;
    const id = atributo(a, 'numFmtId') ?? '0';
    if (n === 'numFmt') codigos.set(id, atributo(a, 'formatCode') ?? '');
    else if (nasCelulas) estilos.push(codigos.get(id) ?? id);
  }
  return estilos;
}
/** "C7" é a coluna 2 (a primeira é 0). */
const colunaDe = (endereco: string): number | undefined => {
  const letras = /^[A-Z]+/.exec(endereco)?.[0];
  return letras ? [...letras].reduce((n, letra) => n * 26 + letra.charCodeAt(0) - 64, 0) - 1 : undefined;
};

interface Livro { frases: string[]; formatos: string[]; de1904: boolean }
interface Celula { coluna: number; tipo: string; estilo: number; v: string; f: string; t: string }
function valorDe(c: Celula, livro: Livro): string {
  if (c.tipo === 's') return livro.frases[Number(c.v)] ?? '';
  if (c.tipo === 'inlineStr') return c.t;
  if (!c.v) return c.f && `=${c.f}`; // fórmula que nunca foi calculada
  if (c.tipo === 'b') return c.v === '1' ? 'sim' : 'não';
  if ((c.tipo && c.tipo !== 'n') || !Number.isFinite(Number(c.v))) return c.v;
  return dataDoExcel(Number(c.v), livro.formatos[c.estilo] ?? '', livro.de1904) ?? String(Number(Number(c.v).toPrecision(15))); // 8.1999999999999993 é 8.2
}
function lerPlanilha(xml: string, livro: Livro, limite: number): string[] {
  const linhas: string[] = [];
  let linha: string[] = [], proxima = 0, c: Celula | undefined, campo: 'v' | 'f' | 't' | undefined, total = 0;
  const fecharLinha = () => { if (linha.length) linhas.push(Array.from(linha, (x) => x ?? '').join(' | ')); linha = []; proxima = 0; };
  for (const [o, n, a] of ler(xml)) {
    if (o === 'texto') { if (c && campo) c[campo] += n; }
    else if (n === 'row') fecharLinha();
    else if (n === 'v' || n === 'f' || n === 't') campo = o === 'abre' ? n : undefined;
    else if (n === 'c' && o === 'abre') {
      // célula vazia não vem no arquivo: sem olhar o endereço, as colunas sairiam do lugar
      c = { coluna: colunaDe(atributo(a, 'r') ?? '') ?? proxima, tipo: atributo(a, 't') ?? '', estilo: Number(atributo(a, 's') ?? 0), v: '', f: '', t: '' };
      if (c.coluna < MAX_COLUNA) proxima = c.coluna + 1; else c = undefined;
    } else if (n === 'c' && c) {
      const valor = valorDe(c, livro).slice(0, MAX_CELULA).replace(/\r?\n/g, ' ');
      if (valor) {
        total += valor.length + 3 * Math.max(1, c.coluna - linha.length); // conta os separadores das colunas puladas
        linha[c.coluna] = valor;
      }
      c = undefined;
      if (total > limite) break;
    }
  }
  fecharLinha();
  return linhas;
}
function lerExcel(pacote: Pacote, principal: string, xml: string): TextoDoOffice {
  const ligacoes = pacote.ligacoes(principal), secoes = new Secoes();
  const parteDoTipo = (tipo: string) => { const parte = doTipo(ligacoes, tipo); return parte ? pacote.xml(parte) : ''; };
  const livro: Livro = { frases: lerFrases(parteDoTipo('sharedStrings')), formatos: lerFormatos(parteDoTipo('styles')), de1904: false };
  for (const [o, n, a] of ler(xml)) {
    if (o !== 'abre') continue;
    if (n === 'workbookPr') livro.de1904 = ['1', 'true'].includes(atributo(a, 'date1904') ?? '');
    const folha = n === 'sheet' ? ligacoes.get(atributo(a, ':id') ?? '') : undefined;
    if (folha?.tipo === 'worksheet') secoes.juntar(`## Planilha: ${atributo(a, 'name') ?? ''}`, (sobra) => lerPlanilha(pacote.xml(folha.parte), livro, sobra));
  }
  return secoes.pronto('Excel');
}

// ---------- entrada ----------
const LEITORES = new Map([['document', lerWord], ['workbook', lerExcel], ['presentation', lerPowerPoint]]);
function lerPacote(bytes: Uint8Array, nome: string): TextoDoOffice | undefined {
  const pacote = abrirPacote(bytes, nome), principal = doTipo(pacote.ligacoes(''), 'officeDocument');
  if (!principal) return undefined;
  const xml = pacote.xml(principal);
  // o que o arquivo é vem do conteúdo (a primeira etiqueta), não da extensão
  for (const [o, n] of ler(xml)) if (o === 'abre') return LEITORES.get(n)?.(pacote, principal, xml);
  return undefined;
}

const FORMATO_NOVO: Record<string, string> = { doc: '.docx', xls: '.xlsx', xlsb: '.xlsx', ppt: '.pptx', pps: '.pptx' };
/** O texto do arquivo, ou um erro com a frase para mostrar à pessoa. */
export function lerOffice(bytes: Uint8Array, nome: string): TextoDoOffice {
  const novo = FORMATO_NOVO[nome.split('.').pop()!.toLowerCase()];
  const salvar = `Abra no programa dele, escolha "Salvar como" e o formato ${novo ?? '.docx, .xlsx ou .pptx'}, e anexe de novo.`;
  // o arquivo antigo e o arquivo com senha usam a mesma embalagem, que começa assim
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error(novo ? `${nome} está num formato antigo, que o Gyde não lê. ${salvar}` : `${nome} tem senha ou está num formato antigo. Tire a senha, salve e anexe de novo.`);
  let lido: TextoDoOffice | undefined;
  try {
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) lido = lerPacote(bytes, nome);
  } catch (e) {
    throw e instanceof Aviso ? e : new Error(`Não consegui ler ${nome}: o arquivo parece danificado. ${salvar}`, { cause: e });
  }
  if (!lido) throw new Error(`${nome} não é um arquivo do Word, Excel ou PowerPoint que o Gyde consiga ler. ${salvar}`);
  if (!lido.texto.trim()) throw new Error(`${nome} não tem texto para ler.`);
  return { ...lido, texto: lido.texto.slice(0, MAX_TEXTO) };
}
