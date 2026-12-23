// Estado do chat do Gyde: conversas, mensagens, a resposta em andamento (streaming), anexos e modelos.
// Os componentes (ListaConversas, Mensagens, Compositor, SeletorModelo) só leem este estado e chamam as ações daqui.
import * as C from '$contratos';
import type { TMensagem, TResumoConversa } from '$contratos';
import { pedir, enviar as enviarApi, corpo, mensagemDe } from '../api.ts';
import { toast } from '../util.ts';
import { registrarUltima, atualizarUso, uso, nomeModelo, numero, type Consumo } from '../config/uso.svelte.ts';
import { projectFromFolder, projectFromZip } from '../projeto.ts';
import { lerEventos } from './sse.ts';
import { carregarFormulas } from '../formulas.ts';
import { ehOffice, lerDocumento } from '../documentos.ts';

export const MODELO_PADRAO = 'gyde-1';
const LADO_MAX_IMAGEM = 1600;
const MAX_ARQUIVO = 25 * 1024 * 1024;
const MAX_ANEXOS = 20; // o mesmo limite do servidor

export type Anexo = { kind: 'image' | 'file'; name: string; dataUrl?: string; text?: string };
export type Pendente = Anexo & { carregando: boolean; sub?: string };
export interface SkillAtiva { id: string; nome: string; icone: string; secoes?: string[] }
export interface SugestaoSkill { id: string; nome: string; icone: string; descricao: string }
export interface AgenteAtivo { id: string; nome: string; fazendo: string }
export interface SkillInstalada { comando: string; nome: string; descricao: string; icone: string }
type Opcao = { id: string; label: string; hint: string };
type Modo = 'new' | 'regenerate' | 'edit' | 'retry';
interface Envio { mode: Modo; messageId?: string; content?: string; attachments?: Anexo[]; model: string; kind: 'chat' | 'image'; pesquisar: boolean }

export const chat = $state({
  nome: '', // primeiro nome de quem está usando (saudação)
  convId: null as string | null,
  titulo: '',
  modeloConversa: null as string | null,
  mensagens: [] as TMensagem[],
  // extras que só existem nesta sessão: modelo real e tokens da resposta que acabou de chegar
  metaExtra: {} as Record<string, string>,
  metaSkills: {} as Record<string, SkillAtiva[]>, // skills que guiaram cada resposta (selo acima dela)
  votos: {} as Record<string, number>, // polegar de cada resposta (1 ou -1), guardado só neste computador
  metaSugestao: {} as Record<string, SugestaoSkill>, // skill do catálogo que ajudaria (nenhuma instalada servia)
  metaAgente: {} as Record<string, AgenteAtivo>, // agente especializado que respondeu (quando o pedido precisou)
  conversas: [] as TResumoConversa[],
  busca: '',
  listaCarregada: false,
  pendentes: [] as Pendente[],
  texto: '',
  transmitindo: false,
  temporaria: null as { id: string; content: string; attachments: Anexo[] } | null, // pergunta enviada, ainda não confirmada
  chaves: {} as Record<string, string>, // pergunta confirmada -> id provisório dela: na tela continua sendo o mesmo elemento
  chegou: '', // resposta que acabou de ficar pronta: a tela mostra isso uma vez (Mensagens.svelte)
  resposta: null as null | { texto: string; status: string; skills: SkillAtiva[]; agente: AgenteAtivo | null; sugestao: SugestaoSkill | null; erro: string | null; envio: Envio | null },
  marcas: [{ id: MODELO_PADRAO, label: 'Gyde 1', hint: '' }] as Opcao[],
  modelos: [] as Opcao[],
  modelo: MODELO_PADRAO,
  modoImagem: false,
  modoPesquisa: false, // a próxima pergunta vai com pesquisa na internet
  imagensAtivas: false,
  skills: [] as SkillInstalada[],
  rolar: 0, // incrementa para pedir "descer até o fim" (forçado)
});

// respostas chegando agora, uma por conversa: abrir outra conversa não corta a resposta nem trava o campo da que foi aberta
interface Fluxo { controle: AbortController; resposta: NonNullable<typeof chat.resposta>; temporaria: typeof chat.temporaria }
// eslint-disable-next-line svelte/prefer-svelte-reactivity -- não é para a tela reagir: quem reage é o estado "chat"
const fluxos = new Map<string, Fluxo>();
const fluxoAtual = () => (chat.convId ? fluxos.get(chat.convId) : undefined);
// o que a pessoa escreveu volta para o campo quando o envio não é aceito, mesmo que a tela recarregue (sessão expirada)
const RASCUNHO = 'gyde-rascunho';
try { chat.texto = sessionStorage.getItem(RASCUNHO) ?? ''; sessionStorage.removeItem(RASCUNHO); } catch { /* sem storage */ }
const salvo = () => { try { return (localStorage.getItem('model') || MODELO_PADRAO).replace(/^bugo-/, 'gyde-'); } catch { return MODELO_PADRAO; } };
// embaixo da resposta: o nome do modelo que respondeu (respostas antigas podem ter guardado só "Gyde 1")
export const rotuloModelo = (id: string | null | undefined) => chat.marcas.find((m) => m.id === id)?.label ?? (id === 'auto' ? 'Automático' : nomeModelo(id));

// ---------- conversas ----------
let ultimaLista = 0; // a resposta de uma busca antiga que chega atrasada não troca a lista da nova
export async function carregarConversas() {
  const esta = ++ultimaLista;
  try {
    const termo = chat.busca.trim();
    const { conversations } = await pedir(`/api/conversations${termo ? `?q=${encodeURIComponent(termo)}` : ''}`, C.ListaConversas);
    if (esta !== ultimaLista) return;
    chat.conversas = conversations;
  } catch (e) { toast(mensagemDe(e)); }
  chat.listaCarregada = true;
}

// cada abertura ganha um número; uma resposta que chega depois de outra abertura (ou de "Nova conversa") é ignorada,
// senão a conversa antiga voltaria para a tela por cima da nova
let ultimaAbertura = 0;
let provisorias = 0;
export async function abrirConversa(id: string, { manterRolagem = false } = {}) {
  const esta = ++ultimaAbertura;
  try {
    const c = await pedir(`/api/conversations/${id}`, C.Conversa);
    await carregarFormulas((c.messages ?? []).map((m) => m.content).join('\n')); // já abre desenhada, sem o texto pular
    if (esta !== ultimaAbertura) return;
    chat.convId = c.id; chat.titulo = c.title === 'Nova conversa' ? '' : c.title; chat.modeloConversa = c.model;
    const vivo = fluxos.get(c.id);
    chat.mensagens = c.messages ?? []; chat.resposta = vivo?.resposta ?? null; chat.transmitindo = Boolean(vivo);
    chat.temporaria = c.messages?.at(-1)?.role === 'user' ? null : vivo?.temporaria ?? null; // pergunta a caminho, que o servidor ainda não guardou
    chat.modelo = c.model.replace(/^bugo-/, 'gyde-');
    document.title = c.title === 'Nova conversa' ? 'Gyde' : `${c.title} · Gyde`;
    if (!manterRolagem) chat.rolar++;
    pedir(`/api/conversations/${c.id}/votos`, C.VotosDaConversa).then((v) => { if (esta === ultimaAbertura) chat.votos = v.votos; }).catch(() => {});
  } catch {
    if (esta !== ultimaAbertura) return;
    toast('Conversa não encontrada');
    location.hash = '#/';
  }
}

export function novaConversa() {
  ultimaAbertura++;
  Object.assign(chat, { transmitindo: false, convId: null, titulo: '', modeloConversa: null, mensagens: [], resposta: null, temporaria: null });
  chat.modelo = salvo();
  try { localStorage.setItem('model', chat.modelo); } catch { /* sem storage */ }
  document.title = 'Gyde';
}

export async function definirModelo(id: string) {
  chat.modelo = id;
  try { localStorage.setItem('model', id); } catch { /* sem storage */ }
  if (chat.convId) await enviarApi(`/api/conversations/${chat.convId}`, { method: 'PATCH', body: JSON.stringify({ model: id }) }).catch(() => {});
}
export function restaurarModeloPadrao() { try { localStorage.removeItem('model'); } catch { /* sem storage */ } chat.modelo = MODELO_PADRAO; }

export async function carregarModelos() {
  try { const r = await pedir('/api/models', C.Modelos); chat.marcas = r.brand; chat.modelos = r.models; } catch { /* fica só com o Gyde 1 */ }
}

export async function renomear(id: string, titulo: string) {
  await enviarApi(`/api/conversations/${id}`, { method: 'PATCH', body: JSON.stringify({ title: titulo }) }).catch((e) => toast(mensagemDe(e)));
  if (id === chat.convId) chat.titulo = titulo;
  carregarConversas();
}
export async function fixar(c: TResumoConversa) {
  try { await enviarApi(`/api/conversations/${c.id}`, { method: 'PATCH', body: JSON.stringify({ pinned: !c.pinned }) }); carregarConversas(); } catch (e) { toast(mensagemDe(e)); }
}
export async function excluir(c: TResumoConversa) {
  if (!confirm(`Excluir a conversa "${c.title}"? Isso não pode ser desfeito.`)) return;
  try { await enviarApi(`/api/conversations/${c.id}`, { method: 'DELETE' }); if (c.id === chat.convId) location.hash = '#/'; carregarConversas(); } catch (e) { toast(mensagemDe(e)); }
}
export async function exportar(id: string) {
  const c = await pedir(`/api/conversations/${id}`, C.Conversa);
  const linhas = [`# ${c.title}`, ''];
  for (const m of c.messages ?? []) linhas.push(m.role === 'user' ? '## Você' : `## Gyde${m.model ? ` (${m.model})` : ''}`, '', m.content, '');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([linhas.join('\n')], { type: 'text/markdown' })), download: `${c.title.replace(/[\\/:*?"<>|]/g, '')}.md` });
  a.click(); URL.revokeObjectURL(a.href);
}

// ---------- anexos ----------
function reduzirImagem(arquivo: File) {
  return new Promise<string>((ok, falha) => {
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, LADO_MAX_IMAGEM / Math.max(img.width, img.height));
      const tela = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * escala), height: Math.round(img.height * escala) });
      tela.getContext('2d')!.drawImage(img, 0, 0, tela.width, tela.height);
      URL.revokeObjectURL(img.src);
      ok(tela.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => falha(new Error(`Não consegui abrir a imagem ${arquivo.name}.`));
    img.src = URL.createObjectURL(arquivo);
  });
}

// projeto inteiro (pasta ou .zip) vira um anexo só, com a árvore e os arquivos de código
export async function adicionarProjeto(rotulo: string, montar: () => Promise<{ text: string; sub?: string }>) {
  const item: Pendente = { name: rotulo, kind: 'file', carregando: true };
  chat.pendentes.push(item);
  const i = chat.pendentes.length - 1;
  try {
    Object.assign(chat.pendentes[i]!, await montar(), { carregando: false });
    if (!chat.texto.trim()) chat.texto = '/revisar Revise este projeto: entenda a estrutura, aponte bugs e más práticas em ordem de importância e me diga o que melhorar primeiro.';
  } catch (e) {
    chat.pendentes.splice(chat.pendentes.indexOf(chat.pendentes[i]!), 1);
    toast(`Não consegui ler o projeto: ${mensagemDe(e)}`);
  }
}
export const adicionarPasta = (arquivos: FileList) => { if (arquivos.length) adicionarProjeto((arquivos[0] as File & { webkitRelativePath: string }).webkitRelativePath.split('/')[0]!, () => projectFromFolder(arquivos)); };
export const adicionarZip = (arquivo: File) => adicionarProjeto(arquivo.name, () => projectFromZip(arquivo));

export async function adicionarArquivos(arquivos: File[]) {
  for (const arquivo of arquivos) {
    if (chat.pendentes.length >= MAX_ANEXOS) { toast(`No máximo ${MAX_ANEXOS} anexos por mensagem.`); break; }
    if (arquivo.size > MAX_ARQUIVO) { toast(`${arquivo.name} passa de 25 MB`); continue; }
    if (/\.zip$/i.test(arquivo.name)) { await adicionarZip(arquivo); continue; }
    chat.pendentes.push({ name: arquivo.name, carregando: true, kind: arquivo.type.startsWith('image/') ? 'image' : 'file' });
    const item = chat.pendentes[chat.pendentes.length - 1]!;
    try {
      if (item.kind === 'image') item.dataUrl = await reduzirImagem(arquivo);
      else if (arquivo.type === 'application/pdf' || /\.pdf$/i.test(arquivo.name)) {
        const r = await enviarApi<{ text: string; pages: number }>('/api/extract', { method: 'POST', body: arquivo });
        if (!r.text) throw new Error(`O PDF ${arquivo.name} não tem texto selecionável.`);
        item.text = r.text; item.sub = `PDF · ${r.pages} pág.`;
      } else if (ehOffice(arquivo.name)) Object.assign(item, await lerDocumento(arquivo));
      else {
        const conteudo = await arquivo.text();
        if (conteudo.includes('\0')) throw new Error(`${arquivo.name} não é um arquivo de texto, então o Gyde não consegue ler.`);
        item.text = conteudo; item.sub = 'Texto';
      }
      item.carregando = false;
    } catch (e) {
      chat.pendentes.splice(chat.pendentes.indexOf(item), 1);
      toast(mensagemDe(e));
    }
  }
}

// ---------- enviar e receber a resposta em streaming ----------
export const podeEnviar = () => chat.transmitindo || Boolean(chat.texto.trim()) || chat.pendentes.some((a) => !a.carregando);
// Parar: pede ao servidor para encerrar. Ele grava o que já chegou e manda o fim ("done") pela conexão aberta, e a
// resposta parcial fica na tela como uma mensagem normal. Antes, a tela cortava a conexão e recarregava a conversa na
// mesma hora; se a recarga chegasse antes de o servidor gravar, a resposta parcial sumia (e o teste falhava às vezes).
// Se o servidor não confirmar, corta aqui mesmo (e recarrega, como antes).
export async function parar() {
  const fluxo = fluxoAtual(), id = chat.convId;
  if (!fluxo || !id) return;
  const c = fluxo.controle;
  let parado = false;
  try { parado = (await pedir(`/api/conversations/${id}/parar`, C.Parada, { method: 'POST' })).parado; } catch { /* servidor sem resposta */ }
  if (!parado) c.abort();
  else setTimeout(() => { if (fluxos.get(id) === fluxo) c.abort(); }, 5000); // garantia: se o fim não chegar, não fica preso
}

export async function enviar({ mode = 'new', messageId, content, attachments }: { mode?: Modo; messageId?: string; content?: string; attachments?: Anexo[] } = {}) {
  if (chat.transmitindo) return;
  if (!chat.convId) {
    const abertura = ultimaAbertura;
    chat.transmitindo = true; // dois Enter juntos não criam duas conversas
    try {
      const c = await pedir('/api/conversations', C.Conversa, corpo({ model: chat.modelo }));
      if (abertura !== ultimaAbertura) return; // a pessoa abriu outra conversa enquanto esta era criada
      chat.convId = c.id; chat.modeloConversa = c.model;
      history.replaceState(null, '', `#/c/${c.id}`);
    } catch (e) { toast(mensagemDe(e)); return; } finally { if (abertura === ultimaAbertura) chat.transmitindo = false; }
  }
  const pendentes = chat.pendentes;
  if (mode === 'new' && content === undefined) {
    content = chat.texto;
    attachments = chat.pendentes.filter((a) => !a.carregando).map(({ kind, name, dataUrl, text }) => ({ kind, name, dataUrl, text }));
    if (!content.trim() && !attachments.length) return;
    chat.texto = ''; chat.pendentes = [];
  }
  // tira da tela o que a resposta nova vai substituir; o servidor só apaga quando ela existe, então se der erro tudo volta
  const antes = mode === 'regenerate' || mode === 'edit' ? chat.mensagens : null;
  if (antes) {
    const i = chat.mensagens.findIndex((m) => m.id === messageId);
    if (i !== -1) chat.mensagens = chat.mensagens.slice(0, i);
  }
  const envio: Envio = { mode, messageId, content, attachments, model: chat.modelo, kind: mode === 'new' && chat.modoImagem ? 'image' : 'chat', pesquisar: mode !== 'regenerate' && chat.modoPesquisa };
  if (envio.kind === 'image') chat.modoImagem = false;
  if (envio.pesquisar) chat.modoPesquisa = false;
  // a resposta pertence a esta conversa: se a pessoa abrir outra (ou "Nova conversa"), o que ainda chegar é ignorado,
  // senão uma mensagem da conversa antiga aparece na nova
  const minhaConversa = chat.convId;
  const abertura = ultimaAbertura; // reabrir a mesma conversa também recarrega as mensagens
  const atual = () => chat.convId === minhaConversa;
  chat.transmitindo = true;
  chat.temporaria = mode === 'new' || mode === 'edit' ? { id: `provisoria-${++provisorias}`, content: content ?? '', attachments: attachments ?? [] } : null;
  chat.resposta = { texto: '', status: '', skills: [], agente: null, sugestao: null, erro: null, envio };
  chat.rolar++;
  const resposta = chat.resposta; // continua recebendo o texto mesmo com outra conversa na tela
  const fluxo: Fluxo = { controle: new AbortController(), resposta, temporaria: chat.temporaria };
  fluxos.set(minhaConversa, fluxo);
  const terminou = () => { if (fluxos.get(minhaConversa) !== fluxo) return; fluxos.delete(minhaConversa); if (atual()) chat.transmitindo = false; };
  let aceita = mode === 'retry' || mode === 'regenerate'; // o servidor já guardou a pergunta

  // o texto chega em pedaços: junta e desenha no máximo uma vez por quadro
  let acumulado = '', quadro = 0;
  const desenhar = () => { quadro = 0; resposta.texto = acumulado; };
  try {
    const res = await fetch(`/api/conversations/${minhaConversa}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-gyde': '1' }, body: JSON.stringify(envio), signal: fluxo.controle.signal });
    if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({})) as { error?: string }).error || `Erro ${res.status}`);
    const leitor = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    for (;;) {
      const { value, done } = await leitor.read();
      if (done) break;
      const lidos = lerEventos(buffer + value);
      buffer = lidos.resto;
      for (const ev of lidos.eventos) {
        if (ev.type === 'user') {
          aceita = true; fluxo.temporaria = null;
          const m = C.Mensagem.parse(ev.message);
          if (atual() && !chat.mensagens.some((x) => x.id === m.id)) { if (chat.temporaria) chat.chaves[m.id] = chat.temporaria.id; chat.mensagens.push(m); }
          if (atual()) chat.temporaria = null;
        }
        else if (ev.type === 'skills') resposta.skills = ev.skills as SkillAtiva[];
        else if (ev.type === 'sugestao-skill') resposta.sugestao = ev.skill as SugestaoSkill;
        else if (ev.type === 'agente') resposta.agente = ev.agente as AgenteAtivo;
        else if (ev.type === 'status') resposta.status = String(ev.text);
        else if (ev.type === 'delta') { acumulado += String(ev.text); if (resposta.status) resposta.status = ''; if (!quadro) quadro = requestAnimationFrame(desenhar); }
        // versão final do servidor (acabamento, código conferido e corrigido): troca o texto que chegou aos pedaços
        else if (ev.type === 'substituir') { acumulado = String(ev.text); resposta.status = ''; if (!quadro) quadro = requestAnimationFrame(desenhar); }
        else if (ev.type === 'done') {
          cancelAnimationFrame(quadro);
          const m = C.Mensagem.parse(ev.message);
          const consumo = ev.consumo as Consumo | undefined;
          if (consumo) { // modelo que respondeu de verdade e tokens, como o provedor informou
            registrarUltima(consumo);
            const orq = ev.orquestracao as { estrategia: string; revisada: boolean; modelos: string[] } | null | undefined;
            // quem mais participou, pelo nome: a pessoa vê quais modelos se juntaram
            const outros = (orq?.modelos ?? []).map(nomeModelo).filter((n, i, todos) => n && n !== nomeModelo(consumo.modelo) && todos.indexOf(n) === i).join(' e ') || 'um 2º modelo';
            const selo = !orq?.revisada ? '' : orq.estrategia === 'comparada' ? `junta respostas com ${outros}` : orq.estrategia === 'especialistas' ? `análise e conferência: ${outros}` : `conferida por ${outros}`;
            const partes = [nomeModelo(consumo.modelo), consumo.tokens?.total != null ? `${numero(consumo.tokens.total)} tokens` : '', selo, consumo.provedor === 'offline' ? 'modelo local, sem internet' : ''].filter(Boolean);
            if (partes.length) chat.metaExtra[m.id] = partes.join(' · ');
            // troca automática para o modelo local muda a qualidade: avisa em vez de trocar em silêncio
            if (consumo.provedor === 'offline' && uso.dados?.modo === 'auto') toast('O FreeLLMAPI não respondeu: esta resposta veio do modelo local, que é mais simples.');
            atualizarUso();
          }
          if (resposta.skills.length) chat.metaSkills[m.id] = resposta.skills;
          if (resposta.agente) chat.metaAgente[m.id] = resposta.agente;
          if (resposta.sugestao) chat.metaSugestao[m.id] = resposta.sugestao;
          if (atual()) { if (!chat.mensagens.some((x) => x.id === m.id)) { chat.chegou = ev.stopped ? '' : m.id; chat.mensagens.push(m); } chat.resposta = null; }
          terminou(); // a conexão segue aberta só para o título: o campo já pode ser usado
        } else if (ev.type === 'title') {
          if (atual()) { chat.titulo = String(ev.title); document.title = `${ev.title} · Gyde`; }
          carregarConversas();
        } else if (ev.type === 'error') throw new Error(String(ev.error));
      }
    }
  } catch (e) {
    cancelAnimationFrame(quadro);
    if (e instanceof DOMException && e.name === 'AbortError') {
      // parado pelo usuário: o servidor salva o que já chegou; recarrega para ficar em sincronia
      terminou();
      if (atual()) await abrirConversa(minhaConversa, { manterRolagem: true });
      // parada antes do primeiro texto, a edição não foi gravada: o texto volta para o campo
      if (mode === 'edit' && atual() && !chat.texto && !chat.mensagens.some((m) => m.role === 'user' && m.content === content)) chat.texto = content ?? '';
    } else if (fluxos.get(minhaConversa) === fluxo) {
      if (!aceita && mode === 'new') { // o servidor nem recebeu: o texto e os anexos voltam para o campo
        try { sessionStorage.setItem(RASCUNHO, content ?? ''); } catch { /* sem storage */ }
        toast(mensagemDe(e));
        if (!chat.texto) { chat.texto = content ?? ''; chat.pendentes = pendentes; }
        if (atual()) { chat.resposta = null; chat.temporaria = null; }
      } else if (atual()) {
        // a resposta antiga volta; se a conversa foi reaberta no meio, a lista já veio inteira do servidor
        if (antes && abertura === ultimaAbertura) { chat.mensagens = antes; chat.temporaria = null; }
        resposta.erro = mensagemDe(e); chat.rolar++;
        // caiu a conexão no meio da troca: o servidor pode já ter gravado o pedaço, e a cópia da tela não vale mais
        if (antes && e instanceof TypeError) { terminou(); await new Promise((r) => setTimeout(r, 500)); if (atual() && !chat.transmitindo) { await abrirConversa(minhaConversa, { manterRolagem: true }); toast(mensagemDe(e)); } }
      } else toast(`A resposta da outra conversa falhou: ${mensagemDe(e)}`);
    }
  } finally {
    terminou();
    if (aceita) { try { sessionStorage.removeItem(RASCUNHO); } catch { /* sem storage */ } }
    carregarConversas();
  }
}

// "Tentar de novo" depois de um erro: se a pergunta já foi salva, pede só uma resposta nova; senão (ou se era uma edição ou
// "Gerar de novo", que deixam a conversa como estava), reenvia tudo
export function tentarDeNovo() {
  const envio = chat.resposta?.envio;
  chat.resposta = null;
  if (envio?.pesquisar) chat.modoPesquisa = true; // a pesquisa pedida vale também na nova tentativa
  const troca = envio?.mode === 'edit' || envio?.mode === 'regenerate';
  if (!troca && chat.mensagens.at(-1)?.role === 'user') enviar({ mode: 'retry' });
  else if (envio) { chat.temporaria = null; enviar({ mode: envio.mode, messageId: envio.messageId, content: envio.content, attachments: envio.attachments }); }
}

/** Polegar numa resposta: clicar de novo no mesmo tira o voto. Fica só no banco deste computador. */
export async function votar(messageId: string, valor: 1 | -1) {
  const novo = chat.votos[messageId] === valor ? 0 : valor;
  try {
    await pedir(`/api/mensagens/${messageId}/voto`, C.Voto, corpo({ valor: novo }));
    if (novo) chat.votos[messageId] = novo; else delete chat.votos[messageId];
  } catch (e) { toast(mensagemDe(e)); }
}
