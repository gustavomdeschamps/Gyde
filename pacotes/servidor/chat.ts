// Chat do Gyde: conversas, mensagens com resposta em streaming, títulos automáticos, imagens e leitura de PDF.
import express from 'express';
import type { Express } from 'express';
import { randomUUID } from 'node:crypto';
import type { AsyncRoute, Db, ErroGyde, MensagemIA, Router, Usuario } from './tipos.ts';
import { consulta, comoErro } from './tipos.ts';
import { cadeiaDe, CADEIAS, completar } from './motor.ts';
import { redigir } from './seguranca.ts';
import { classificar, SOFTWARE } from './ia/classificar.ts';
import { selecionarHistorico, tamanhoDe, type Anexo } from './ia/contexto.ts';
import { PROMPT_RESUMO, sistemaDoChat } from './ia/prompts.ts';
import { pedePesquisa, PESQUISA_COM_IMAGEM, PESQUISA_DESLIGADA, SEM_PESQUISA, textoDasFontes, type Achado, type Pesquisa } from './ia/pesquisa.ts';
import { conferirFontes, type PesquisaDaResposta } from './ia/conferir-fontes.ts';
import { limparResposta } from './ia/filtro.ts';
import { conferirResposta } from './ia/conferir-resposta.ts';
import { respostaCortada, type Orquestrador } from './ia/orquestrador.ts';
import type { Catalogo } from './ia/catalogo.ts';
import type { PreferenciasIA } from './ia/rotas.ts';
import { profileSummary, type Preferencias } from './perfil.ts';
import type { Uso } from './uso.ts';
import type { Imagens } from './imagens.ts';
import type { SkillAtiva, SkillListada } from './skills-sistema.ts';
import { textoDaSkillNoPedido } from './skills-sistema.ts';
import { escolherAgente, textoDoAgente } from './ia/agentes.ts';
import * as C from '../compartilhado/contratos.ts';
import { responder } from './contratos-servidor.ts';
import { registrarErro } from './diagnostico.ts';

// Formatos guardados no banco
interface Conversa { id: string; user_id: string | null; title: string; model: string; pinned: number; created_at: number; updated_at: number; resumo: string; resumo_ate: number }
interface LinhaMensagem { id: string; conversation_id: string; role: 'user' | 'assistant'; content: string; attachments: string; model: string | null; created_at: number; pesquisa: string | null }
type Mensagem = Omit<LinhaMensagem, 'attachments' | 'pesquisa'> & { attachments: Anexo[]; pesquisa?: PesquisaDaResposta | null };

// Modelos da marca: nomes que o usuário vê. A escolha real é do orquestrador (ia/orquestrador.ts).
const GYDE_MODELS: Record<string, { label: string; hint: string }> = {
  'gyde-1': { label: 'Gyde 1', hint: 'Escolhe sozinho um modelo grátis para cada pedido e troca se um falhar.' },
  'gyde-1-pro': { label: 'Gyde 1 Pro', hint: 'Um segundo modelo confere a resposta. Mais lento e usa mais da sua cota grátis.' },
};
const DEFAULT_MODEL = 'gyde-1';

// anexos vêm do navegador: só passam os campos conhecidos, com tipos conferidos
export const limparAnexos = (lista: unknown): Anexo[] => (Array.isArray(lista) ? lista : [])
  .filter((a): a is Record<string, unknown> => Boolean(a) && typeof a === 'object' && (a.kind === 'image' || a.kind === 'file'))
  .slice(0, 20)
  .map((a) => ({ kind: a.kind as Anexo['kind'], name: String(a.name ?? 'anexo').slice(0, 200), ...(typeof a.dataUrl === 'string' ? { dataUrl: a.dataUrl } : {}), ...(typeof a.text === 'string' ? { text: a.text } : {}) }));

interface Opcoes {
  router: Router; catalogo: Catalogo; uso: Uso; imagens: Imagens; asyncRoute: AsyncRoute; preferencias: Preferencias;
  orquestrador: Orquestrador; pesquisa: Pesquisa; preferenciasIA: (userId: string) => PreferenciasIA;
  skills: { activeFor: (userId: string, texto: string) => { ativas: SkillAtiva[]; sugestao: SkillListada | null } };
  memoria: { promptFor: (userId: string) => string; learnFrom: (user: Usuario, historico: Mensagem[], resposta: string, cadeia: string[]) => unknown };
}

export function setupChat(app: Express, db: Db, { router, catalogo, uso, imagens, asyncRoute, preferencias, skills, memoria, orquestrador, preferenciasIA, pesquisa }: Opcoes) {
  const { getSetting } = preferencias;
  const q = {
    listConvs: consulta<Omit<Conversa, 'user_id' | 'created_at'>>(db, `SELECT id, title, model, pinned, updated_at FROM conversations WHERE user_id = ?
                           ORDER BY pinned DESC, updated_at DESC LIMIT 500`),
    searchConvs: consulta<Omit<Conversa, 'user_id' | 'created_at'>>(db, `SELECT DISTINCT c.id, c.title, c.model, c.pinned, c.updated_at FROM conversations c
                             LEFT JOIN messages m ON m.conversation_id = c.id
                             WHERE c.user_id = ? AND (c.title LIKE ? ESCAPE '\\' OR m.content LIKE ? ESCAPE '\\')
                             ORDER BY c.pinned DESC, c.updated_at DESC LIMIT 200`),
    getConv: consulta<Conversa>(db, 'SELECT * FROM conversations WHERE id = ? AND user_id = ?'),
    insertConv: db.prepare('INSERT INTO conversations (id, user_id, title, model, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'),
    touchConv: db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?'),
    deleteConv: db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?'),
    getMessages: consulta<LinhaMensagem>(db, 'SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at, rowid'),
    getMessage: consulta<LinhaMensagem>(db, 'SELECT * FROM messages WHERE id = ? AND conversation_id = ?'),
    insertMessage: db.prepare(`INSERT INTO messages (id, conversation_id, role, content, attachments, model, created_at, pesquisa)
                               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
    deleteFrom: db.prepare('DELETE FROM messages WHERE conversation_id = ? AND (created_at > ? OR (created_at = ? AND rowid >= ?))'),
    rowidOf: consulta<{ r: number; created_at: number }>(db, 'SELECT rowid AS r, created_at FROM messages WHERE id = ? AND conversation_id = ?'),
  };
  const parseMessage = (m: LinhaMensagem): Mensagem => ({ ...m, attachments: JSON.parse(m.attachments) as Anexo[], pesquisa: m.pesquisa ? JSON.parse(m.pesquisa) as PesquisaDaResposta : null });
  // created_at precisa ser estritamente crescente dentro de uma conversa.
  let lastTs = 0;
  const now = () => (lastTs = Math.max(Date.now(), lastTs + 1));

  // Partes da memória do Gyde que valem para todo modelo desta conversa.
  function extrasDoSistema(user: Usuario, activeSkills: SkillAtiva[], nota: string, programacao: boolean): string[] {
    const extras: string[] = [];
    const profile = profileSummary(user, programacao);
    const about = getSetting(user.id, 'about_user');
    const style = getSetting(user.id, 'response_style');
    if (profile) extras.push(`Perfil do usuário:\n${profile}`);
    const remembered = memoria.promptFor(user.id);
    if (remembered) extras.push(remembered);
    if (about) extras.push(`Sobre o usuário:\n${about}`);
    if (style) extras.push(`Como o usuário quer as respostas:\n${style}`);
    if (nota) extras.push(nota);
    // só as partes da skill que cabem no limite (passos e checklist sempre): veja trechoDaSkill
    for (const s of activeSkills) extras.push(textoDaSkillNoPedido(s, s.trecho));
    return extras;
  }

  // Conversa longa: guarda um resumo do que ficou de fora do contexto. Em segundo plano; se falhar, fica a lista de pedidos.
  // tarefas internas (título, resumo, memória, prompt de imagem): modelos utilitários primeiro, depois os da resposta
  const uteis = (reserva: string[]) => catalogo.fixa(CADEIAS.util ?? ['auto'], reserva);
  async function atualizarResumo(conv: Conversa, historico: Mensagem[], cortadas: number, reserva: string[] = []) {
    if (cortadas - conv.resumo_ate < 8) return;
    const trecho = historico.slice(conv.resumo_ate, cortadas).map((m) => `${m.role === 'user' ? 'Pessoa' : 'Gyde'}: ${redigir(m.content.slice(0, 1200))}`).join('\n\n');
    try {
      const { texto } = await completar(router, {
        cadeia: uteis(reserva), temperature: 0.1, tempoLimite: 45_000,
        messages: [{ role: 'system', content: PROMPT_RESUMO }, { role: 'user', content: `${conv.resumo ? `RESUMO ATÉ AGORA:\n${conv.resumo}\n\n` : ''}CONVERSA:\n${trecho}` }],
      });
      db.prepare('UPDATE conversations SET resumo = ?, resumo_ate = ? WHERE id = ?').run(texto.trim().slice(0, 3000), cortadas, conv.id);
    } catch { /* o resumo é um extra */ }
  }

  async function generateTitle(convId: string, firstUserText: string, reserva: string[] = []) {
    try {
      const { texto } = await completar(router, {
        cadeia: uteis(reserva), tempoLimite: 20_000,
        messages: [
          { role: 'system', content: 'Dê um título de 2 a 6 palavras, em português, que diga o assunto concreto desta conversa (o lugar, o tema, o erro, o conceito). Exemplos bons: "Roteiro de cinco dias em Salvador", "Diferença entre MEI e ME", "Erro de índice em Python". Ruins: "Dúvida", "Ajuda com código", "Pergunta". Responda só com o título, sem aspas nem ponto final.' },
          { role: 'user', content: firstUserText.slice(0, 2000) },
        ],
      });
      const title = limparResposta(texto).replace(/["*#\n]/g, '').trim().slice(0, 80);
      if (title) db.prepare('UPDATE conversations SET title = ? WHERE id = ?').run(title, convId);
      return title;
    } catch {
      return null;
    }
  }

  // Modelos de imagem entendem melhor inglês: o Gyde reescreve o pedido antes de gerar.
  async function improveImagePrompt(text: string) {
    try {
      const { principal } = await orquestrador.planejar(classificar(text), { modo: 'rapido', tamanho: text.length, reserva: [] });
      const { texto } = await completar(router, {
        cadeia: uteis(principal), tempoLimite: 30_000,
        messages: [
          { role: 'system', content: 'Rewrite the user request as a single detailed English prompt for an image generation model (subject, style, composition, lighting). Keep any text that must appear in the image in its original language, in quotes. Reply with the prompt only.' },
          { role: 'user', content: text.slice(0, 2000) },
        ],
      });
      return texto.trim();
    } catch {
      return text;
    }
  }

  // Na lista só aparecem as opções do Gyde; o modelo de verdade é escolhido por trás e aparece embaixo de cada resposta.
  app.get('/api/models', (_req, res) => {
    responder(res, C.Modelos, { brand: Object.entries(GYDE_MODELS).map(([id, m]) => ({ id, label: m.label, hint: m.hint })), models: [] });
  });

  app.get('/api/conversations', (req, res) => {
    const term = String(req.query.q || '').trim();
    const padrao = `%${term.replace(/[\\%_]/g, '\\$&')}%`; // % e _ procurados como texto
    const rows = term ? q.searchConvs.all(req.user.id, padrao, padrao) : q.listConvs.all(req.user.id);
    responder(res, C.ListaConversas, { conversations: rows });
  });

  app.post('/api/conversations', (req, res) => {
    const id = randomUUID();
    const t = now();
    q.insertConv.run(id, req.user.id, 'Nova conversa', String(req.body?.model || DEFAULT_MODEL), t, t);
    responder(res, C.Conversa, q.getConv.get(id, req.user.id)!, 201);
  });

  app.get('/api/conversations/:id', (req, res) => {
    const conv = q.getConv.get(req.params.id, req.user.id);
    if (!conv) return res.status(404).json({ error: 'Conversa não encontrada.' });
    responder(res, C.Conversa, { ...conv, messages: q.getMessages.all(conv.id).map(parseMessage) });
  });

  app.patch('/api/conversations/:id', (req, res) => {
    const conv = q.getConv.get(req.params.id, req.user.id);
    if (!conv) return res.status(404).json({ error: 'Conversa não encontrada.' });
    const { title, model, pinned } = req.body || {};
    if (typeof title === 'string' && title.trim()) db.prepare('UPDATE conversations SET title = ? WHERE id = ?').run(title.trim().slice(0, 120), conv.id);
    if (typeof model === 'string' && model) db.prepare('UPDATE conversations SET model = ? WHERE id = ?').run(model, conv.id);
    if (typeof pinned === 'boolean') db.prepare('UPDATE conversations SET pinned = ? WHERE id = ?').run(pinned ? 1 : 0, conv.id);
    responder(res, C.Conversa, q.getConv.get(conv.id, req.user.id)!);
  });

  app.delete('/api/conversations/:id', (req, res) => {
    if (q.getConv.get(req.params.id, req.user.id)) respondendo.get(req.params.id)?.abort(); // não gasta cota com quem não existe mais
    q.deleteConv.run(req.params.id, req.user.id);
    res.status(204).end();
  });

  // Apagar TODAS as conversas do chat desta conta (a tela pede confirmação antes).
  app.delete('/api/conversations', (req, res) => {
    for (const [id, c] of respondendo) if (q.getConv.get(id, req.user.id)) c.abort();
    const { changes } = db.prepare('DELETE FROM conversations WHERE user_id = ?').run(req.user.id);
    res.json({ apagadas: changes });
  });

  // Extrai texto de PDFs enviados pelo navegador.
  app.post('/api/extract', express.raw({ type: () => true, limit: '30mb' }), asyncRoute(async (req, res) => {
    const { extractText, getDocumentProxy } = await import('unpdf');
    try {
      const pdf = await getDocumentProxy(new Uint8Array(req.body));
      const { text, totalPages } = await extractText(pdf, { mergePages: true });
      res.json({ text: text.trim(), pages: totalPages });
    } catch {
      res.status(422).json({ error: 'Não consegui ler esse PDF (ele pode estar protegido ou ser só imagem).' });
    }
  }));

  /**
   * Envia uma mensagem e devolve a resposta em streaming (Server-Sent Events).
   * body: { content, attachments, model, mode: 'new' | 'regenerate' | 'edit' | 'retry', messageId, kind: 'chat' | 'image', pesquisar: boolean }
   */
  // Parar: quem corta é o servidor. Ele grava o que já foi escrito e manda o "done" pela conexão que já está aberta, então
  // a tela recebe a resposta parcial junto com o fim (sem precisar recarregar e sem corrida com a gravação).
  const respondendo = new Map<string, AbortController>(); // conversa -> resposta em andamento
  const pesquisaFalhou = new Set<string>(); // respostas que saíram sem a pesquisa pedida: "Gerar de novo" tenta pesquisar outra vez
  app.post('/api/conversations/:id/parar', (req, res) => {
    const conv = q.getConv.get(String(req.params.id), req.user.id);
    if (!conv) return res.status(404).json({ error: 'Conversa não encontrada.' });
    const c = respondendo.get(conv.id);
    c?.abort();
    responder(res, C.Parada, { parado: Boolean(c) });
  });

  app.post('/api/conversations/:id/messages', asyncRoute(async (req, res) => {
    const conv = q.getConv.get(String(req.params.id), req.user.id);
    if (!conv) return res.status(404).json({ error: 'Conversa não encontrada.' });

    // uma resposta por vez em cada conversa (duas abas); a que acabou de ser parada tem um instante para gravar
    for (let i = 0; i < 30 && respondendo.get(conv.id)?.signal.aborted; i++) await new Promise((r) => setTimeout(r, 100));
    if (respondendo.has(conv.id)) return res.status(409).json({ error: 'O Gyde ainda está respondendo nesta conversa (talvez em outra aba). Espere terminar ou pare a resposta.' });

    const { content = '', model, mode = 'new', messageId } = (req.body || {}) as { content?: unknown; model?: string; mode?: string; messageId?: string };
    const attachments = limparAnexos(req.body?.attachments);
    let isImage = req.body?.kind === 'image';
    // "Gerar de novo" numa imagem gera outra imagem.
    if (mode === 'regenerate' && messageId) isImage ||= /^!\[/.test(q.getMessage.get(messageId, conv.id)?.content || '');
    // e numa resposta com pesquisa, pesquisa de novo
    const querPesquisa = req.body?.pesquisar === true || (mode === 'regenerate' && Boolean(messageId && (pesquisaFalhou.has(messageId) || q.getMessage.get(messageId, conv.id)?.pesquisa)));
    // conversas antigas (ou pedidos de fora) com um modelo avulso passam a usar o Gyde 1: a escolha do modelo é do roteador
    const pedido = String(model || conv.model || DEFAULT_MODEL).replace(/^bugo-/, 'gyde-');
    const chosenModel = GYDE_MODELS[pedido] ? pedido : DEFAULT_MODEL;
    if (chosenModel !== conv.model) db.prepare('UPDATE conversations SET model = ? WHERE id = ?').run(chosenModel, conv.id);

    // "Gerar de novo" e "Editar" trocam a mensagem apontada e o que veio depois dela. A troca no banco só acontece quando a
    // resposta nova existe: se a IA falhar, a conversa fica como estava.
    const troca = mode === 'regenerate' || mode === 'edit';
    let history = q.getMessages.all(conv.id).map(parseMessage);
    if (troca) {
      const i = history.findIndex((m) => m.id === messageId);
      if (i === -1) return res.status(400).json({ error: 'Mensagem de referência inválida.' });
      history = history.slice(0, i);
    }
    const gravarPergunta = (m: { id: string; content: string; created_at: number }) => q.insertMessage.run(m.id, conv.id, 'user', m.content, JSON.stringify(attachments), null, m.created_at, null);
    let userMessage: { id: string; role: 'user'; content: string; attachments: Anexo[]; created_at: number } | null = null;
    if (mode === 'new' || mode === 'edit') {
      if (!String(content).trim() && attachments.length === 0) return res.status(400).json({ error: 'Mensagem vazia.' });
      userMessage = { id: randomUUID(), role: 'user', content: String(content), attachments, created_at: now() };
      if (!troca) gravarPergunta(userMessage);
      history = [...history, { ...userMessage, conversation_id: conv.id, model: null }];
    }
    if (history.at(-1)?.role !== 'user') return res.status(400).json({ error: 'Nada para responder.' });
    const isFirstExchange = history.length === 1;

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    const send = (event: Record<string, unknown>) => res.write(`data: ${JSON.stringify(event)}\n\n`);
    if (userMessage) send({ type: 'user', message: userMessage });
    const ultima = history.at(-1)!;
    const { ativas: activeSkills, sugestao } = skills.activeFor(req.user.id, ultima.content);
    // a tela mostra "Usando a skill X" (e quais partes dela entraram); sem nenhuma instalada que sirva, sugere uma do catálogo
    if (activeSkills.length) send({ type: 'skills', skills: activeSkills.map((s) => ({ id: s.id, nome: s.nome, icone: s.icone, secoes: s.trecho.secoes })) });
    else if (sugestao) send({ type: 'sugestao-skill', skill: { id: sugestao.id, nome: sugestao.nome, icone: sugestao.icone, descricao: sugestao.descricao } });

    const controller = new AbortController();
    res.on('close', () => controller.abort());
    respondendo.set(conv.id, controller);

    let answer = '';
    let servedModel = chosenModel;
    let consumo: Awaited<ReturnType<Orquestrador['executar']>>['consumo'] = null; // informados pelo provedor
    let orquestracao: { estrategia: string; revisada: boolean; mudou: boolean; chamadas: number; modelos: string[] } | null = null;
    let conferencia: PesquisaDaResposta | null = null;
    let failure: ErroGyde | null = null;
    let cortadas = 0;
    let cadeiaDaResposta: string[] = []; // reserva para o título e o resumo quando os modelos utilitários não estão disponíveis
    const started = Date.now();
    const registro = uso.iniciar(req.user.id, isImage ? 'imagem' : 'chat');
    try {
      if (isImage) {
        const request = ultima.content;
        send({ type: 'status', text: 'Criando a imagem…' });
        const prompt = await improveImagePrompt(request);
        const url = await imagens.gerar(prompt, controller.signal);
        servedModel = imagens.modelo.split('/').pop() ?? imagens.modelo;
        const alt = request.replace(/[[\]\n]/g, ' ').slice(0, 120);
        answer = `![${alt}](${url})\n\n*Prompt usado:* ${prompt.replace(/\n/g, ' ')}`;
        send({ type: 'delta', text: answer });
      } else {
        // O núcleo entende o pedido, escolhe modelo e estratégia e devolve uma resposta só (ia/orquestrador.ts).
        const comImagem = ultima.attachments?.some((x) => x.kind === 'image');
        const arquivos = ultima.attachments?.filter((x) => x.kind === 'file') ?? [];
        const classificacao = classificar(ultima.content, { comImagem, comArquivo: arquivos.length > 0, tamanhoAnexos: arquivos.reduce((n, a) => n + (a.text?.length ?? 0), 0) });
        const selecao = selecionarHistorico(history, { resumo: conv.resumo });
        cortadas = selecao.cortadas;
        // agente especializado: só quando o pedido precisa (regras, sem chamada a mais) e sem skill do mesmo assunto ativa
        const agente = activeSkills.length || comImagem ? null : escolherAgente(ultima.content, classificacao);
        if (agente) send({ type: 'agente', agente: { id: agente.id, nome: agente.nome, fazendo: agente.fazendo } });
        // "não entendi" no meio de uma conversa de código ainda é sobre código: valem as últimas perguntas
        const programacao = history.filter((m) => m.role === 'user').slice(-3).some((m) => SOFTWARE.has(classificar(m.content).tarefa));
        const extras = [...extrasDoSistema(req.user, activeSkills, selecao.nota, programacao), ...(agente ? [textoDoAgente(agente)] : [])];
        let achado: Achado | null = null;
        const pesquisar = Boolean(ultima.content.trim()) && (querPesquisa || pedePesquisa(ultima.content));
        if (pesquisar) {
          if (comImagem) extras.push(PESQUISA_COM_IMAGEM);
          else if (!pesquisa.permitida()) extras.push(PESQUISA_DESLIGADA);
          else {
            send({ type: 'status', text: 'Pesquisando na internet…' });
            achado = await pesquisa.pesquisar(ultima.content, controller.signal, history.slice(0, -1).filter((m) => m.role === 'user').slice(-2).map((m) => m.content));
            extras.push(achado ? textoDasFontes(achado, ultima.content) : SEM_PESQUISA);
            send({ type: 'status', text: achado ? `Lendo ${achado.fontes.length === 1 ? 'uma página' : `${achado.fontes.length} páginas`}…` : 'A pesquisa não funcionou agora. Respondendo sem ela…' });
          }
        }
        const mensagens: MensagemIA[] = [{ role: 'system', content: sistemaDoChat({ tarefa: classificacao.tarefa, extras }) }, ...selecao.mensagens];
        const prefs = preferenciasIA(req.user.id);
        const plano = await orquestrador.planejar(classificacao, {
          modo: chosenModel === 'gyde-1-pro' ? 'capricho' : prefs.modo,
          especialistas: prefs.especialistas,
          desligados: prefs.desligados,
          tamanho: tamanhoDe(mensagens),
          reserva: comImagem ? CADEIAS.visao ?? [] : cadeiaDe(chosenModel).filter((m) => m !== 'auto'),
        });
        cadeiaDaResposta = plano.principal;
        const r = await orquestrador.executar(plano, {
          mensagens, signal: controller.signal, registro, userId: req.user.id, origem: 'chat',
          aoEscrever: (texto) => { answer += texto; send({ type: 'delta', text: texto }); },
          aoStatus: (texto) => send({ type: 'status', text: texto }),
        });
        if (r.modelo) servedModel = r.modelo; // guarda o modelo que respondeu de verdade, para aparecer embaixo da resposta
        // acabamento do texto e, em pedido de programação, o código conferido rodando (corrige até 2 vezes antes de salvar)
        if (answer && !controller.signal.aborted) {
          const conferida = await conferirResposta({
            texto: answer, mensagens, router, cadeia: plano.principal, signal: controller.signal,
            verificar: !respostaCortada(answer) && SOFTWARE.has(classificacao.tarefa),
            aoStatus: (texto) => send({ type: 'status', text: texto }),
          });
          if (conferida.texto !== answer) { answer = conferida.texto; send({ type: 'substituir', text: answer }); }
        }
        consumo = r.consumo;
        if (achado && answer && !controller.signal.aborted) {
          send({ type: 'status', text: 'Conferindo as fontes com outro modelo…' });
          const cadeia = await orquestrador.cadeiaDeConferencia({ autor: r.modelo, desligados: prefs.desligados, tamanho: 25_000 });
          conferencia = await conferirFontes({ resposta: answer, achado, pergunta: ultima.content, router, cadeia, autor: r.modelo, signal: controller.signal });
        } else if (achado && answer) conferencia = { onde: achado.onde, fontes: achado.fontes.map(({ id, titulo, url }) => ({ id, titulo, url })), afirmacoes: [], conferidaPor: null, faltaram: 0 };
        orquestracao = { estrategia: r.estrategia, revisada: r.revisadaPorOutro, mudou: r.mudou, chamadas: r.chamadas, modelos: r.modelos };
      }
    } catch (e) {
      const err = comoErro(e);
      if (err.name !== 'AbortError') { failure = err; registrarErro(err, isImage ? 'imagem do chat' : 'resposta do chat'); }
    }
    registro.fim(controller.signal.aborted ? 'cancelado' : answer ? 'ok' : uso.resultadoDe(failure), failure?.message);
    if (respondendo.get(conv.id) === controller) respondendo.delete(conv.id);
    if (!q.getConv.get(conv.id, req.user.id)) return void res.end(); // a conversa foi excluída durante a resposta

    if (answer) {
      const assistant = { id: randomUUID(), role: 'assistant', content: answer, attachments: [], model: servedModel, created_at: now(), pesquisa: conferencia };
      if (querPesquisa && !conferencia) pesquisaFalhou.add(assistant.id);
      db.exec('BEGIN');
      try {
        const alvo = troca && q.rowidOf.get(messageId!, conv.id);
        if (alvo) q.deleteFrom.run(conv.id, alvo.created_at, alvo.created_at, alvo.r);
        if (troca && userMessage) gravarPergunta(userMessage);
        q.insertMessage.run(assistant.id, conv.id, 'assistant', answer, '[]', servedModel, assistant.created_at, conferencia ? JSON.stringify(conferencia) : null);
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      q.touchConv.run(Date.now(), conv.id);
      if (!res.writableEnded) send({ type: 'done', message: assistant, elapsedMs: Date.now() - started, stopped: controller.signal.aborted, consumo, orquestracao });
      if (!isImage) { memoria.learnFrom(req.user, history, answer, uteis(cadeiaDaResposta)); void atualizarResumo(conv, history, cortadas, cadeiaDaResposta); } // em segundo plano
    } else if (!res.writableEnded) {
      send({ type: 'error', error: failure?.message || 'O modelo não devolveu nenhuma resposta. Tente de novo ou troque o modelo.' });
    }
    q.touchConv.run(Date.now(), conv.id);

    if (isFirstExchange && answer && conv.title === 'Nova conversa') {
      const title = await generateTitle(conv.id, history[0]!.content || history[0]!.attachments.map((a) => a.name).join(', '), cadeiaDaResposta);
      if (title && !res.writableEnded) send({ type: 'title', title });
    }
    res.end();
  }));
}
