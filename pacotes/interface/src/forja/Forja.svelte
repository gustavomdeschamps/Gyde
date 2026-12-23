<script lang="ts">
  // Forja: o chat do Gyde com acesso à pasta de um projeto. Sem sessão (id = null) mostra a tela inicial; com sessão,
  // a conversa daquele projeto. Os dados vêm conferidos pelos contratos ($contratos), os eventos viram itens em estado.ts.
  import { onDestroy, tick } from 'svelte';
  import * as C from '$contratos';
  import type { TSessaoForja } from '$contratos';
  import { desktop } from '../desktop.ts';
  import { pedir, enviar, corpo, mensagemDe } from '../api.ts';
  import { flip } from 'svelte/animate';
  import { fade } from 'svelte/transition';
  import { abre, fecha, marcador, tempo } from '../movimento.ts';
  import { ic } from './icones.ts';
  import { aplicar, fecharPendentes, type Item, type Evento } from './estado.ts';
  import Turno from './Turno.svelte';
  import Cidade from './Cidade.svelte';
  import AoVivo from './AoVivo.svelte';
  import { avisarCidade, sinalDoEvento } from './sinais-cidade.ts';
  import { menuDoCampo, escolher, type ItemMenu } from './menu-campo.ts';

  type Recente = { id: string; pasta: string; titulo: string; updated_at: number; disponivel: boolean };
  type AnexoNovo = { nome: string; tipo: 'imagem' | 'arquivo'; dataUrl?: string; texto?: string; tamanho: number };

  let { id, recentes, renderMarkdown, toast, ontrabalho }: {
    id: string | null; recentes: Recente[]; renderMarkdown: (t: string) => string; toast: (t: string) => void;
    ontrabalho: (ocupado: boolean) => void;
  } = $props();

  // a mensagem escrita antes de conectar uma pasta sobrevive à troca de tela (é enviada quando o projeto abre)
  const pendente = (globalThis as { __forjaPendente?: string | null; __forjaRascunho?: string | null });

  let sessao = $state<TSessaoForja | null>(null);
  let erro = $state('');
  let itens = $state<Item[]>([]);
  let agora = $state(Date.now());
  let texto = $state('');
  let anexos = $state<AnexoNovo[]>([]);
  let arrastando = $state(false);
  let menuAberto = $state(false);
  let arvore = $state<{ aberta: boolean; texto: string; erro: string }>({ aberta: false, texto: '', erro: '' });
  let controle: AbortController | null = null;
  let trabalhando = $state(false);
  // aba aberta: a conversa com a Forja ou a Cidade do código (mapa da pasta)
  let vista = $state<'conversa' | 'cidade'>('conversa');
  let ocupadoBotao = $state(false);
  let rolagem: HTMLElement | undefined = $state();
  let campo: HTMLTextAreaElement | undefined = $state();
  // Ao vivo: o projeto ligado ao lado da conversa (AoVivo.svelte); a versão sobe quando a Forja muda arquivos
  let aoVivoAberto = $state(false);
  let versaoArquivos = $state(0);
  let recarga: ReturnType<typeof setTimeout> | null = null;
  const recarregarPrevia = () => { if (!aoVivoAberto) return; if (recarga) clearTimeout(recarga); recarga = setTimeout(() => { versaoArquivos++; }, 250); };
  // "Pedir à Forja" (erro do Ao vivo ou cartão de um prédio da Cidade): o texto vai para o campo da Forja; a pessoa confere e envia
  async function pedirConserto(erroTexto: string) {
    vista = 'conversa'; texto = erroTexto;
    await tick(); ajustarAltura(); campo?.focus();
  }
  const MUDA_ARQUIVO = new Set(['escrever', 'editar', 'apagar', 'desfazer']);

  // menu do campo: "/" no começo mostra os comandos, "@" mostra os arquivos do projeto (menu-campo.ts)
  let cursor = $state(0);
  let arquivosProjeto = $state<string[] | null>(null);
  let menuFechadoEm = $state<string | null>(null); // Esc fecha até o texto mudar
  let ativo = $state(0);
  const menuCampo = $derived(id && menuFechadoEm !== texto ? menuDoCampo(texto, cursor, arquivosProjeto ?? []) : null);
  $effect(() => { void menuCampo?.itens.length; ativo = 0; });
  function lerCursor() {
    cursor = campo?.selectionStart ?? texto.length;
    // a lista de arquivos só é buscada quando a pessoa digita "@" pela primeira vez
    if (id && arquivosProjeto === null && /(^|\s)@[^\s]*$/.test(texto.slice(0, cursor))) {
      arquivosProjeto = [];
      pedir(`/api/codigo/sessoes/${id}/lista-arquivos`, C.ListaArquivos).then((r) => { arquivosProjeto = r.arquivos; }).catch(() => {});
    }
  }
  async function escolherItem(item: ItemMenu) {
    const m = menuCampo; if (!m) return;
    if (item.comando?.acao === 'desfazer') { texto = ''; await tick(); ajustarAltura(); desfazer(); return; }
    const r = escolher(texto, m, item);
    texto = r.texto; await tick();
    campo?.setSelectionRange(r.cursor, r.cursor); campo?.focus(); cursor = r.cursor; ajustarAltura();
  }
  function teclaNoCampo(e: KeyboardEvent) {
    const m = menuCampo;
    if (m) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); ativo = (ativo + (e.key === 'ArrowDown' ? 1 : m.itens.length - 1)) % m.itens.length; return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); escolherItem(m.itens[ativo]!); return; }
      if (e.key === 'Escape') { e.preventDefault(); menuFechadoEm = texto; return; }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviarTarefa(); }
  }

  const nomeDaPasta = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() || p;
  const quando = (ms: number) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  const tamanho = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const TEXTO_OK = /\.(txt|md|js|mjs|cjs|ts|tsx|jsx|json|py|java|c|cpp|h|cs|go|rs|rb|php|html|css|scss|sql|xml|ya?ml|toml|ini|csv|log|sh|bat|ps1|kt|swift|dart|vue|svelte)$/i;
  const urlAnexo = (arquivo: string) => `/api/codigo/sessoes/${id}/anexos/${arquivo}`;
  const outros = $derived(recentes.filter((r) => r.id !== sessao?.id).slice(0, 6));

  const relogio = setInterval(() => { if (trabalhando) agora = Date.now(); }, 1000); // o relógio do turno mostra segundos: 1 vez por segundo basta
  // tarefa rodando em outra aba (ou antes de recarregar): acompanha até ela terminar
  const acompanhar = setInterval(async () => {
    if (!sessao?.trabalhando || trabalhando || !id) return;
    try { mostrar(await pedir(`/api/codigo/sessoes/${id}`, C.SessaoForja)); } catch { /* tenta de novo no próximo */ }
  }, 2000);
  onDestroy(() => { clearInterval(relogio); clearInterval(acompanhar); });
  function mostrar(s: TSessaoForja) {
    if (s.id !== id || trabalhando) return;
    const lista: Item[] = [];
    for (const ev of s.eventos) aplicar(lista, ev as Evento);
    if (!s.trabalhando) fecharPendentes(lista, s.updated_at);
    sessao = s; itens = lista; agora = Date.now();
  }

  async function descer() { await tick(); if (rolagem) rolagem.scrollTop = rolagem.scrollHeight; }
  // quem subiu para ler um passo não é puxado de volta a cada novidade: aparece o botão "Ir para o fim"
  let longeDoFim = $state(false);
  const distanciaDoFim = () => (rolagem ? rolagem.scrollHeight - rolagem.scrollTop - rolagem.clientHeight : 0);
  const medirFim = () => { longeDoFim = distanciaDoFim() > 160; };

  async function carregar() {
    erro = ''; itens = [];
    if (!id) { sessao = null; return; }
    try {
      mostrar(await pedir(`/api/codigo/sessoes/${id}`, C.SessaoForja));
      await descer();
      campo?.focus();
      if (pendente.__forjaPendente) { texto = pendente.__forjaPendente; pendente.__forjaPendente = null; await tick(); enviarTarefa(); }
      else if (pendente.__forjaRascunho) { texto = pendente.__forjaRascunho; pendente.__forjaRascunho = null; await tick(); ajustarAltura(); campo?.focus(); } // pedido do VS Code: só escreve, quem envia é a pessoa
    } catch (e) { erro = mensagemDe(e); sessao = null; }
  }
  let abertura: Promise<void> = Promise.resolve();
  $effect(() => { void id; vista = 'conversa'; aoVivoAberto = false; abertura = carregar(); });

  function alternarPrevia() { aoVivoAberto = !aoVivoAberto; }


  // no app de desktop a janela de pasta é a nativa; no navegador, o servidor abre a do Windows
  const escolherPasta = async () => (desktop ? desktop.escolherPasta() : (await enviar<{ pasta: string | null }>('/api/codigo/escolher-pasta', { method: 'POST' })).pasta);

  async function conectarPasta(): Promise<boolean> {
    ocupadoBotao = true; menuAberto = false;
    try {
      const pasta = await escolherPasta();
      if (!pasta) return false; // cancelou a janela
      const r = await enviar<{ id: string }>('/api/codigo/sessoes', corpo({ pasta }));
      location.hash = `#/agente/${r.id}`;
      return true;
    } catch (e) { toast(mensagemDe(e)); return false; } finally { ocupadoBotao = false; }
  }

  async function reconectar() {
    ocupadoBotao = true;
    try {
      const pasta = await escolherPasta();
      if (pasta) { await pedir(`/api/codigo/sessoes/${id}/reconectar`, C.Reconexao, corpo({ pasta })); toast('Pasta reconectada. O histórico continua.'); await carregar(); }
    } catch (e) { toast(mensagemDe(e)); } finally { ocupadoBotao = false; }
  }

  async function alternarArvore() {
    arvore.aberta = !arvore.aberta;
    if (!arvore.aberta) return;
    arvore = { aberta: true, texto: '', erro: '' };
    try { arvore.texto = (await enviar<{ arvore: string }>(`/api/codigo/sessoes/${id}/arquivos`)).arvore; } catch (e) { arvore.erro = mensagemDe(e); }
  }

  // sem caminho: a última tarefa inteira; com caminho: só aquele arquivo (botão ao lado dele no resumo)
  let desfeitos = $state<string[]>([]);
  // o turno da última tarefa que mudou arquivos: é o único que o servidor ainda pode desfazer arquivo por arquivo
  const chaveDaUltimaMudanca = $derived.by(() => {
    for (let i = itens.length - 1; i >= 0; i--) {
      const it = itens[i]!;
      const m = it.tipo === 'turno' ? it.fim?.mudancas : undefined;
      if (m && m.criados.length + m.modificados.length + m.apagados.length > 0) return it.chave;
    }
    return -1;
  });
  $effect(() => { void chaveDaUltimaMudanca; desfeitos = []; }); // tarefa nova com mudanças: a lista de desfeitos recomeça
  async function desfazer(caminho?: string) {
    if (trabalhando || !sessao) return;
    if (!confirm(caminho ? `Desfazer a mudança da Forja em ${caminho}? Ele volta ao que era antes da última tarefa.` : 'Desfazer a última tarefa da Forja? Os arquivos que ela mudou voltam ao que eram antes (os que você editou depois ficam como estão).')) return;
    try {
      const r = await enviar<{ saida: string; podeDesfazer: boolean; restaurados?: string[] }>(`/api/codigo/sessoes/${id}/desfazer`, { method: 'POST', ...(caminho ? { body: JSON.stringify({ caminho }) } : {}) });
      desfeitos = caminho ? [...desfeitos, ...(r.restaurados ?? [])] : [];
      aplicar(itens, { tipo: 'desfeito', texto: r.saida }); sessao.podeDesfazer = r.podeDesfazer; descer(); recarregarPrevia();
    } catch (e) { toast(mensagemDe(e)); }
  }

  async function apagarConversa() {
    if (!confirm('Apagar esta conversa? Os arquivos do projeto não são apagados.')) return;
    await enviar(`/api/codigo/sessoes/${id}`, { method: 'DELETE' }).catch((e) => toast(mensagemDe(e)));
    location.hash = '#/agente';
  }

  async function responderConfirmacao(idConf: string, aprovado: boolean) {
    try { await enviar(`/api/codigo/sessoes/${id}/confirmar`, corpo({ id: idConf, aprovado })); } catch (e) { toast(mensagemDe(e)); }
  }

  // ---------- anexos ----------
  const ler = (f: File) => new Promise<string>((ok, falha) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => falha(r.error); if (f.type.startsWith('image/')) r.readAsDataURL(f); else r.readAsText(f); });
  async function anexar(lista: File[]) {
    for (const f of lista) {
      try {
        if (anexos.length >= 8) { toast('No máximo 8 anexos por mensagem.'); break; }
        if (/^image\/(png|jpeg|webp|gif)$/.test(f.type)) {
          if (f.size > 6 * 1048576) { toast(`${f.name}: imagem maior que 6 MB.`); continue; }
          anexos.push({ nome: f.name || 'print.png', tipo: 'imagem', dataUrl: await ler(f), tamanho: f.size });
        } else if (TEXTO_OK.test(f.name)) {
          if (f.size > 200_000) { toast(`${f.name}: arquivo de texto grande demais (máx. 200 KB).`); continue; }
          anexos.push({ nome: f.name, tipo: 'arquivo', texto: await ler(f), tamanho: f.size });
        } else toast(`${f.name}: tipo não aceito. Anexe imagens (PNG, JPG, WEBP, GIF) ou arquivos de texto/código.`);
      } catch { toast(`Não consegui ler ${f.name}.`); }
    }
  }
  let seletor: HTMLInputElement | undefined = $state();

  function ajustarAltura() { if (!campo) return; campo.style.height = 'auto'; campo.style.height = `${Math.min(campo.scrollHeight, 220)}px`; }

  // ---------- enviar uma tarefa e acompanhar ao vivo ----------
  async function enviarTarefa() {
    if (controle) return;
    if (!id) { // sem projeto: guarda o pedido e abre a escolha de pasta
      const t = texto.trim(); if (!t) return;
      pendente.__forjaPendente = t; toast('Escolha a pasta do projeto para a Forja trabalhar.');
      if (!(await conectarPasta())) pendente.__forjaPendente = null;
      return;
    }
    // sessão ainda abrindo (computador lento): espera, senão a resposta dela chegaria no meio da tarefa e seria descartada
    const alvo = id; await abertura; if (controle || id !== alvo) return;
    const t = texto.trim(); if (!t && !anexos.length) return;
    const anexosEnviados = anexos;
    const lista = anexos.map(({ nome, tipo, dataUrl, texto: conteudo }) => ({ nome, tipo, dataUrl, texto: conteudo }));
    texto = ''; anexos = []; await tick(); ajustarAltura();
    controle = new AbortController(); trabalhando = true; ontrabalho(true); agora = Date.now();
    let aceita = false;
    try {
      const res = await fetch(`/api/codigo/sessoes/${id}/tarefa`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-gyde': '1' }, body: JSON.stringify({ texto: t, anexos: lista }), signal: controle.signal });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({})) as { error?: string }).error || `Erro ${res.status}`);
      aceita = true;
      const leitor = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = '';
      for (;;) {
        const { value, done } = await leitor.read(); if (done) break;
        buf += value; let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const linha = buf.slice(0, i); buf = buf.slice(i + 2);
          if (!linha.startsWith('data: ')) continue;
          const ev = JSON.parse(linha.slice(6)) as Evento;
          const pertoDoFim = distanciaDoFim() < 160 || ev.tipo === 'tarefa' || ev.tipo === 'confirmar'; // a confirmação espera a pessoa: sempre aparece
          if (ev.tipo === 'fim') { if (sessao) sessao.podeDesfazer = Boolean(ev.podeDesfazer); } else aplicar(itens, ev, true);
          if (ev.tipo === 'resultado' && ev.ok && MUDA_ARQUIVO.has(String(ev.nome))) recarregarPrevia();
          { const sinal = sinalDoEvento(ev); if (sinal) avisarCidade(sinal); } // a Cidade (se aberta) acende o prédio
          if (pertoDoFim) descer(); else tick().then(medirFim);
        }
      }
    } catch (e) {
      const parado = e instanceof DOMException && e.name === 'AbortError';
      const msg = parado ? 'Parado por você.' : mensagemDe(e);
      if (itens.some((x) => x.tipo === 'turno' && !x.fim)) aplicar(itens, { tipo: 'erro', texto: msg });
      else toast(msg);
      if (!aceita && !texto && !anexos.length) { texto = t; anexos = anexosEnviados; await tick(); ajustarAltura(); } // a tarefa nem começou: o pedido volta para o campo
    }
    fecharPendentes(itens, Date.now());
    controle = null; trabalhando = false; ontrabalho(false); campo?.focus({ preventScroll: true });
  }

  const sugestoes = $derived(sessao ? ['Explique como este projeto funciona', 'Analise o projeto e corrija os erros que encontrar',
    sessao.projeto?.testes ? 'Rode os testes e corrija os que falharem' : 'Crie testes para o código principal',
    'Explique o que você pretende mudar antes de começar a melhorar o visual'] : []);
</script>

<svelte:window onclick={(e) => { if (!(e.target as Element).closest?.('.forja-proj')) menuAberto = false; }}
  onkeydown={(e) => { // Esc para a tarefa, como no chat (menu aberto ou diálogo têm a vez)
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (menuAberto) menuAberto = false;
    else if (controle && vista === 'conversa' && !document.querySelector('dialog[open]')) { e.preventDefault(); controle.abort(); }
  }} />

<div class="forja-area" class:com-previa={aoVivoAberto}>
<div class="forja-chat">
  <header class="forja-topo">
    <div class="forja-proj">
      <button type="button" class="forja-proj-btn" aria-haspopup="true" aria-expanded={menuAberto} aria-controls="forjaMenu" onclick={() => (menuAberto = !menuAberto)}>
        <span class="forja-proj-ic" class:on={sessao}>{@html ic.pasta}</span>
        <span class="forja-proj-txt"><b>{sessao ? nomeDaPasta(sessao.pasta) : 'Nenhum projeto conectado'}</b>
          <small>{sessao ? sessao.pasta : 'A Forja só mexe na pasta que você escolher'}</small></span>
        <span class="forja-proj-seta">{@html ic.baixo}</span>
      </button>
      {#if menuAberto}
        <div class="forja-menu" id="forjaMenu" in:abre out:fecha>
          <button type="button" onclick={conectarPasta}>{@html ic.pasta}<span><b>{sessao ? 'Abrir outra pasta…' : 'Conectar uma pasta…'}</b><small>Abre o Explorador de Arquivos</small></span></button>
          {#if outros.length}
            <p class="forja-menu-rot">Recentes</p>
            {#each outros as r (r.id)}<a href="#/agente/{r.id}">{@html ic.pasta}<span><b>{r.titulo}</b><small>{r.disponivel ? '' : 'pasta indisponível · '}{r.pasta}</small></span></a>{/each}
          {/if}
        </div>
      {/if}
    </div>
    {#if sessao?.projeto?.tecnologias.length}
      <span class="forja-tecs" title="Detectado nos arquivos do projeto">{#each sessao.projeto.tecnologias.slice(0, 4) as t}<span>{t}</span>{/each}</span>
    {/if}
    {#if sessao}
      <span class="forja-acoes">
        <button type="button" class="btn small ghost" class:ativo={aoVivoAberto} aria-pressed={aoVivoAberto} title="Liga o projeto (site, servidor ou programa) e mostra ao lado; pede permissão antes de rodar qualquer comando" onclick={alternarPrevia}>{@html ic.aovivo}<span>Ao vivo</span></button>
        {#if sessao.podeDesfazer}<button type="button" class="btn small ghost" title="Volta os arquivos ao que eram antes da última tarefa da Forja" onclick={() => desfazer()}>{@html ic.desfazer}<span>Desfazer</span></button>{/if}
        <button type="button" class="icon-btn" title="Arquivos que a Forja pode ver" aria-label="Arquivos do projeto" aria-expanded={arvore.aberta} onclick={alternarArvore}>{@html ic.arquivos}</button>
        <button type="button" class="icon-btn" title="Apagar esta conversa (os arquivos do projeto ficam)" aria-label="Apagar esta conversa" onclick={apagarConversa}>{@html ic.lixo}</button>
      </span>
    {/if}
  </header>

  {#if sessao}
    <div class="forja-abas" role="tablist" aria-label="Forja" use:marcador={vista}>
      <button type="button" role="tab" id="abaConversa" aria-selected={vista === 'conversa'} aria-controls="painelForja" onclick={() => (vista = 'conversa')}>Conversa</button>
      <button type="button" role="tab" id="abaCidade" aria-selected={vista === 'cidade'} aria-controls="painelForja" disabled={!sessao.pastaEstado.ok} title={sessao.pastaEstado.ok ? 'A pasta do projeto vista como uma cidade' : 'Reconecte a pasta para ver a cidade'} onclick={() => (vista = 'cidade')}>Cidade</button>
    </div>
  {/if}

  {#if arvore.aberta}
    <div class="forja-arvore">
      {#if arvore.erro}<p class="msg-error">{arvore.erro}</p>
      {:else if !arvore.texto}<p class="forja-arvore-info">Carregando…</p>
      {:else}<p class="forja-arvore-info">A Forja só enxerga esta pasta. Arquivos de senhas e chaves (.env, chaves SSH...) ficam de fora. <a href="#/agente">Trocar de projeto</a></p><pre>{arvore.texto}</pre>{/if}
    </div>
  {/if}

  {#if erro}
    <div class="forja-aviso erro" role="alert"><span>{erro}</span><span class="forja-aviso-acoes"><button type="button" class="btn small primary" onclick={carregar}>Tentar de novo</button></span></div>
  {/if}
  {#if sessao && !sessao.pastaEstado.ok}
    <div class="forja-aviso erro" role="alert"><span>{sessao.pastaEstado.texto} O histórico desta conversa continua salvo.</span>
      <span class="forja-aviso-acoes">
        {#if sessao.pastaEstado.temporario}<button type="button" class="btn small ghost" onclick={carregar}>Verificar de novo</button>{/if}
        <button type="button" class="btn small primary" disabled={ocupadoBotao} onclick={reconectar}>Reconectar pasta</button>
      </span></div>
  {/if}
  {#if sessao?.trabalhando && !trabalhando}
    <p class="forja-aviso">A Forja ainda está trabalhando nesta conversa (em outra aba ou depois de recarregar). Espere ela terminar para mandar outra mensagem.</p>
  {/if}

  {#if vista === 'cidade' && id && sessao?.pastaEstado.ok}
  <div class="forja-rolagem" id="painelForja" role="tabpanel" aria-labelledby="abaCidade"><Cidade {id} segundoPlano={aoVivoAberto} onpedirForja={pedirConserto} /></div>
  {:else}
  <div class="forja-rolagem" bind:this={rolagem} onscroll={medirFim} id="painelForja" role={sessao ? 'tabpanel' : undefined} aria-labelledby={sessao ? 'abaConversa' : undefined}><div class="messages">
    {#if !id}
      <div class="ag-vazio"><span class="forja-marca grande">{@html ic.forja}</span>
        <h2>Forja: o Gyde trabalhando no seu projeto</h2>
        <p>Converse como no chat. A diferença é que aqui o Gyde lê, edita e testa os arquivos de verdade, só dentro da pasta que você conectar. Antes de apagar arquivos, instalar pacotes ou acessar a internet, ele pergunta.</p>
        <button type="button" class="btn primary" class:esperando={ocupadoBotao} disabled={ocupadoBotao} onclick={conectarPasta}>{@html ic.pasta}Conectar pasta do projeto</button>
        {#if recentes.length}
          <div class="forja-recentes"><p>Continuar em um projeto</p>
            {#each recentes.slice(0, 4) as r (r.id)}<a href="#/agente/{r.id}">{@html ic.pasta}<span><b>{nomeDaPasta(r.pasta)}</b><small>{r.titulo}</small></span><time>{quando(r.updated_at)}</time></a>{/each}
          </div>
        {/if}
      </div>
    {:else if sessao && !itens.length}
      <div class="ag-vazio"><span class="forja-marca grande">{@html ic.forja}</span>
        <h2>Projeto conectado: {nomeDaPasta(sessao.pasta)}</h2>
        <p>{#if sessao.projeto}{sessao.projeto.arquivos} arquivos{#if sessao.projeto.tecnologias.length}{' · '}{sessao.projeto.tecnologias.join(', ')}{/if}{#if sessao.projeto.testes}{' · testes: '}<code>{sessao.projeto.testes}</code>{:else}{' · nenhum comando de testes encontrado'}{/if}.{/if} O que a Forja deve fazer?</p>
        <div class="ag-sugestoes">{#each sugestoes as s}<button type="button" onclick={() => { texto = s; enviarTarefa(); }}>{s}</button>{/each}</div>
        <p class="ag-dica">No campo abaixo, <kbd>@</kbd> cita um arquivo e <kbd>/</kbd> mostra os comandos.</p>
      </div>
    {/if}
    {#each itens as it (it.chave)}
      {#if it.tipo === 'turno'}
        <Turno turno={it} {agora} {urlAnexo} {renderMarkdown} onconfirmar={responderConfirmacao} {desfeitos}
          ondesfazer={sessao?.podeDesfazer && !trabalhando && it.chave === chaveDaUltimaMudanca ? (c: string) => desfazer(c) : null} />
      {:else if it.tipo === 'desfeito'}
        <div class="forja-desfeito" role="status">{@html ic.desfazer}<span><b>Desfeito</b> {it.texto}</span></div>
      {:else}
        <div class="forja-desfeito" role="status">{@html ic.pasta}<span><b>Pasta reconectada</b> {it.para}</span></div>
      {/if}
    {/each}
  </div>{#if itens.length && longeDoFim}<button type="button" class="ir-fim" onclick={descer} aria-label="Ir para o fim da conversa" in:abre out:fecha>{@html ic.baixo}</button>{/if}</div>

  <form class="composer forja-composer" class:dragging={arrastando} onsubmit={(e) => { e.preventDefault(); if (controle) controle.abort(); else enviarTarefa(); }}
    ondragover={(e) => { if (!id) return; e.preventDefault(); arrastando = true; }}
    ondragleave={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) arrastando = false; }}
    ondrop={(e) => { if (!id) return; e.preventDefault(); arrastando = false; anexar([...(e.dataTransfer?.files ?? [])]); }}>
    {#if id}<div class="drop-hint">Solte as imagens ou arquivos para anexar</div>{/if}
    {#if anexos.length}
      <div class="forja-anexos">
        {#each anexos as a, i (a)}
          <span class="forja-anexo" in:abre|global out:fecha animate:flip={{ duration: tempo('t2') }}>{#if a.tipo === 'imagem'}<img src={a.dataUrl} alt="">{:else}{@html ic.ler}{/if}<span>{a.nome}<small>{tamanho(a.tamanho)}</small></span><button type="button" aria-label="Tirar {a.nome}" onclick={() => anexos.splice(i, 1)}>{@html ic.fechar}</button></span>
        {/each}
      </div>
    {/if}
    {#if menuCampo}
      <ul class="forja-menu-campo" in:fade={{ duration: tempo('t1') }} id="forjaMenuCampo" role="listbox" aria-label={menuCampo.tipo === 'comando' ? 'Comandos da Forja' : 'Arquivos do projeto'}>
        {#each menuCampo.itens as item, i (item.rotulo + (item.descricao ?? ''))}
          <li id="forjaMenuItem{i}" role="option" aria-selected={i === ativo} class:ativo={i === ativo} onmousedown={(e) => { e.preventDefault(); escolherItem(item); }} onmouseenter={() => (ativo = i)}>
            <b>{item.rotulo}</b>{#if item.descricao}<span>{item.descricao}</span>{/if}
          </li>
        {/each}
      </ul>
    {/if}
    <div class="composer-row">
      {#if id}
        <button type="button" class="icon-btn" aria-label="Anexar imagens ou arquivos" title="Anexar imagens (prints, referências) ou arquivos de texto" onclick={() => seletor?.click()}>{@html ic.clipe}</button>
        <input type="file" bind:this={seletor} multiple hidden accept="image/png,image/jpeg,image/webp,image/gif,.txt,.md,.js,.mjs,.ts,.tsx,.jsx,.json,.py,.java,.c,.cpp,.cs,.go,.rs,.php,.html,.css,.sql,.xml,.yml,.yaml,.csv,.log"
          onchange={(e) => { const el = e.currentTarget as HTMLInputElement; anexar([...(el.files ?? [])]); el.value = ''; }}>
      {/if}
      <textarea rows="1" bind:this={campo} bind:value={texto} aria-label="Mensagem para a Forja"
        placeholder={id ? 'Peça algo para este projeto' : 'Diga o que a Forja deve fazer'}
        oninput={() => { ajustarAltura(); lerCursor(); }} onclick={lerCursor} onkeyup={(e) => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) lerCursor(); }}
        role="combobox" aria-autocomplete="list" aria-expanded={Boolean(menuCampo)} aria-controls="forjaMenuCampo" aria-activedescendant={menuCampo ? `forjaMenuItem${ativo}` : undefined}
        onkeydown={teclaNoCampo}
        onpaste={(e) => { const fs = [...(e.clipboardData?.files ?? [])]; if (fs.length && id) { e.preventDefault(); anexar(fs); } }}></textarea>
      <button type="submit" class="send" class:streaming={trabalhando} disabled={!trabalhando && !texto.trim() && !anexos.length} title={trabalhando ? 'Parar (Esc)' : 'Enviar (Enter)'} aria-label={trabalhando ? 'Parar' : 'Enviar'}
        onclick={(e) => { if (e.detail > 1) e.preventDefault(); }}>{@html ic.enviar}</button>
    </div>
  </form>
  {/if}
</div>
{#if aoVivoAberto && id}
  <AoVivo {id} versao={versaoArquivos} onfechar={() => (aoVivoAberto = false)} onpedirForja={pedirConserto} />
{/if}
</div>
