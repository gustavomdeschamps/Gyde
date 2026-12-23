<script lang="ts">
  // A conversa: tela vazia com sugestões, mensagens, a resposta chegando ao vivo e as ações de cada mensagem.
  import { icone as svgIcone, PENSANDO } from '../icones.ts';
  import { tick, untrack } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import type { TMensagem } from '$contratos';
  import { chat, enviar, tentarDeNovo, rotuloModelo, votar, type Anexo, type SkillAtiva, type AgenteAtivo, type SugestaoSkill } from './estado.svelte.ts';
  import { renderMarkdown } from '../markdown.ts';
  import { copiarTexto } from '../util.ts';
  import { abre, fecha, surgir, tempo, treme } from '../movimento.ts';
  import { brilhar, mostrarTexto, textoParcial } from './texto-vivo.ts';
  import { falar, temVoz } from '../voz.ts';
  import Apontar from './Apontar.svelte';
  import Fontes from './Fontes.svelte';
  import PrimeirosPassos from './PrimeirosPassos.svelte';
  // "Mostrar o erro" num print enviado
  let apontando = $state<{ imagem: string; nome: string; pergunta: string } | null>(null);

  const icone = {
    copiar: svgIcone('copy'),
    editar: svgIcone('pencil'),
    repetir: svgIcone('refresh-cw'),
    falar: svgIcone('volume-2'),
    arquivo: svgIcone('file'),
  };
  const SUGESTOES = [
    ['Entender um assunto', 'Me explique, do começo e com exemplos do dia a dia: '],
    ['Planejar algo', 'Me ajude a planejar, com etapas, prazos e custos aproximados: '],
    ['Escrever um texto', 'Escreva um texto pronto para usar sobre: '],
    ['Explicar um erro', 'Meu código deu este erro. Me explique o que significa e como corrigir, passo a passo:\n\n'],
    ['Aprender a programar', 'Quero aprender lógica de programação do zero. Me explique o que são variáveis com um exemplo e me passe um exercício.'],
  ];

  let thread: HTMLElement | undefined = $state();
  let respostaMd: HTMLElement | undefined = $state();
  let conversa: HTMLElement | undefined = $state();
  let editando = $state<string | null>(null); // id da mensagem em edição
  let textoEdicao = $state('');
  const temMensagens = $derived(chat.mensagens.length > 0 || Boolean(chat.temporaria) || Boolean(chat.resposta));
  const ultimaResposta = $derived([...chat.mensagens].reverse().find((m) => m.role === 'assistant')?.id);
  const htmlResposta = $derived(chat.resposta?.texto ? renderMarkdown(textoParcial(chat.resposta.texto)) : '');
  // a pergunta recém-enviada entra na mesma lista: quando o servidor confirma, ela continua sendo o mesmo elemento na tela
  const lista = $derived<TMensagem[]>(chat.temporaria ? [...chat.mensagens, { ...chat.temporaria, role: 'user', created_at: 0 }] : chat.mensagens);

  // descer até o fim: forçado quando pedido (chat.rolar), e acompanhando a resposta enquanto a pessoa está lá embaixo.
  // Subiu um pouco que seja, a tela para de acompanhar; voltou ao fim, acompanha de novo
  let seguindo = true, topoAntes = 0;
  const aoFim = () => { if (!thread) return; thread.scrollTop = temMensagens ? thread.scrollHeight : 0; topoAntes = thread.scrollTop; }; // a tela inicial começa do topo
  $effect(() => { void chat.rolar; seguindo = true; tick().then(() => { seguindo = true; aoFim(); }); });
  $effect(() => {
    untrack(medirFim); // o aviso de rolagem do navegador chega atrasado: confere onde a pessoa está antes de o texto crescer
    if (respostaMd) mostrarTexto(respostaMd, htmlResposta);
    untrack(() => { if (seguindo) aoFim(); else medirFim(); });
  });

  // outra conversa aberta: as mensagens entram juntas. No meio de um envio, não: a conversa nova só está ganhando endereço
  $effect(() => { if (chat.convId && conversa && !untrack(() => chat.transmitindo)) surgir(conversa, { y: 8 }); });

  // longe do fim (a pessoa subiu para ler): aparece o botão "Ir para o fim", em vez de a tela pular sozinha
  let longeDoFim = $state(false);
  function medirFim() {
    if (!thread) return;
    const falta = thread.scrollHeight - thread.scrollTop - thread.clientHeight;
    if (falta < 2) seguindo = true; else if (thread.scrollTop < topoAntes) seguindo = false;
    topoAntes = thread.scrollTop;
    longeDoFim = falta > 320;
  }
  const irParaOFim = () => { thread?.scrollTo({ top: thread.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };

  function sugestao(texto: string) {
    chat.texto = texto;
    tick().then(() => { const campo = document.getElementById('input') as HTMLTextAreaElement | null; campo?.focus(); campo?.dispatchEvent(new Event('input')); });
  }
  function salvarEdicao(m: TMensagem) {
    if (!textoEdicao.trim()) return;
    const texto = textoEdicao; editando = null;
    enviar({ mode: 'edit', messageId: m.id, content: texto, attachments: m.attachments as Anexo[] });
  }
  // a resposta acabou de ficar pronta: a estrela brilha no fim do texto e as ações entram uma depois da outra
  function chegada(el: HTMLElement, id: string) {
    if (chat.chegou !== id) return;
    chat.chegou = '';
    const texto = el.querySelector('.md');
    if (texto) brilhar(texto);
    el.querySelectorAll('.msg-actions > *').forEach((acao, i) => surgir(acao, { y: 4, atraso: i * 35 }));
  }
  const autoAjuste = (el: HTMLTextAreaElement) => { const f = () => { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 220)}px`; }; f(); el.focus(); el.addEventListener('input', f); };
</script>

<!-- quem ajudou nesta resposta: o agente especializado (se o pedido precisou), as skills que entraram e, sem skill
     instalada que sirva, uma do catálogo que ajudaria -->
{#snippet quemAjudou(skills: SkillAtiva[], agente: AgenteAtivo | null, sugestao: SugestaoSkill | null)}
  {#if skills.length || agente || sugestao}
    <div class="skill-chips">
      {#if agente}<span class="skill-chip agente-chip" title="Agente especializado escolhido para este pedido">{@html svgIcone('bot')}<span>Agente {agente.nome}: {agente.fazendo}</span></span>{/if}
      {#each skills as s (s.id)}<a class="skill-chip" href="#/skills/{s.id}" title={s.secoes?.length ? `Partes da skill usadas: ${s.secoes.join(', ')}` : ''}>{@html svgIcone(s.icone)}<span>Usando a skill {s.nome}</span></a>{/each}
      {#if sugestao}<a class="skill-chip sugestao-chip" href="#/skills/{sugestao.id}">{@html svgIcone(sugestao.icone)}<span>A skill {sugestao.nome} ajudaria nisso. Ver e instalar</span></a>{/if}
    </div>
  {/if}
{/snippet}

<!-- a trilha da marca acesa e, ao lado, o que está sendo feito; a frase nova entra suave no lugar da anterior -->
{#snippet trabalhando(frase: string)}
  <div class="status-line">{@html PENSANDO}{#key frase}<span in:fade={{ duration: tempo('t2') }}>{frase}</span>{/key}</div>
{/snippet}

{#snippet anexos(arquivos: Anexo[] | undefined, pergunta: string | null = null)}
  {#if arquivos?.length}
    <div class="msg-attachments">{#each arquivos as a}{#if a.kind === 'image'}
      {#if pergunta !== null && a.dataUrl}
        <span class="anexo-imagem"><img src={a.dataUrl} alt={a.name}><button type="button" class="btn small apontar-btn" onclick={() => (apontando = { imagem: a.dataUrl!, nome: a.name, pergunta })}>Mostrar o erro</button></span>
      {:else}<img src={a.dataUrl} alt={a.name}>{/if}
    {:else}<span class="file-pill">{@html icone.arquivo}<span>{a.name}</span></span>{/if}{/each}</div>
  {/if}
{/snippet}

<section class="thread" class:has-messages={temMensagens} id="thread" aria-live="polite" bind:this={thread} onscroll={medirFim}>
  <div class="empty" id="empty">
    <img class="empty-logo" src="/logo.svg" alt="" width="68" height="68">
    <h1 id="greeting">O que vamos <span class="accent">fazer</span>{chat.nome ? `, ${chat.nome}` : ''}?</h1>
    <p class="empty-sub">Pergunte sobre qualquer assunto, peça um texto ou um plano, mande um arquivo ou construa um projeto. O Gyde escolhe o modelo de IA para cada pedido.</p>
    <PrimeirosPassos onpergunta={sugestao} />
    <div class="suggestions" id="suggestions">
      {#each SUGESTOES as [rotulo, texto], i}<button style="--i:{i}" onclick={() => sugestao(texto!)}>{rotulo}</button>{/each}
    </div>
    <p class="atalhos">Atalhos: <kbd>Enter</kbd> envia · <kbd>Shift</kbd>+<kbd>Enter</kbd> quebra a linha · <kbd>Esc</kbd> para a resposta · <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>C</kbd> copia a última resposta · <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>O</kbd> nova conversa</p>
  </div>
  <div class="messages" id="messages" bind:this={conversa}>
    {#each lista as m (chat.chaves[m.id] ?? m.id)}
      <!-- só a pergunta que acabou de sair do campo entra com movimento: conversa aberta da lista aparece inteira -->
      <article class="msg {m.role}" data-id={m.id} use:chegada={m.id} in:fly={{ y: 18, duration: m.id === chat.temporaria?.id ? tempo('t2') : 0 }}>
        {#if m.role === 'user'}
          {#if editando === m.id}
            <div class="edit-box"><textarea bind:value={textoEdicao} use:autoAjuste aria-label="Editar mensagem"></textarea>
              <div class="dialog-actions"><button class="btn ghost" onclick={() => (editando = null)}>Cancelar</button><button class="btn primary" onclick={() => salvarEdicao(m)}>Enviar</button></div></div>
          {:else}
            {@render anexos(m.attachments as Anexo[], m.content)}
            {#if m.content}<div class="bubble">{m.content}</div>{/if}
            <div class="msg-actions">
              {#if m.id !== chat.temporaria?.id}
                <button title="Copiar" onclick={(e) => copiarTexto(m.content, e.currentTarget)}>{@html icone.copiar}</button>
                <button title="Editar" onclick={() => { if (!chat.transmitindo) { textoEdicao = m.content; editando = m.id; } }}>{@html icone.editar}</button>
              {/if}
            </div>
          {/if}
        {:else}
          {@render quemAjudou(chat.metaSkills[m.id] ?? [], chat.metaAgente[m.id] ?? null, chat.metaSugestao[m.id] ?? null)}
          <div class="md">{@html renderMarkdown(m.content, m.pesquisa?.fontes)}</div>
          {#if m.pesquisa}<Fontes pesquisa={m.pesquisa} />{/if}
          <div class="msg-actions">
            <button title="Copiar" onclick={(e) => copiarTexto(m.content, e.currentTarget)}>{@html icone.copiar}</button>
            {#if temVoz}<button title="Ouvir resposta" onclick={(e) => falar(m.content, e.currentTarget)}>{@html icone.falar}</button>{/if}
            {#if m.id === ultimaResposta}<button title="Gerar de novo" onclick={() => enviar({ mode: 'regenerate', messageId: m.id })}>{@html icone.repetir}</button>{/if}
            <button title="Boa resposta" aria-label="Boa resposta" aria-pressed={chat.votos[m.id] === 1} class:votado={chat.votos[m.id] === 1} onclick={() => votar(m.id, 1)}>{@html svgIcone('thumbs-up')}</button>
            <button title="Resposta ruim" aria-label="Resposta ruim" aria-pressed={chat.votos[m.id] === -1} class:votado={chat.votos[m.id] === -1} onclick={() => votar(m.id, -1)}>{@html svgIcone('thumbs-down')}</button>
            <span class="msg-meta" title={chat.metaExtra[m.id] ? 'Modelo que respondeu e tokens usados, informados pelo provedor' : ''}>{chat.metaExtra[m.id] ?? (m.model ? rotuloModelo(m.model) : '')}</span>
          </div>
        {/if}
      </article>
    {/each}
    {#if !chat.transmitindo && !chat.resposta && !chat.temporaria && chat.mensagens.at(-1)?.role === 'user'}
      <article class="msg assistant"><div class="msg-error"><span>Esta pergunta ficou sem resposta.</span><button type="button" onclick={tentarDeNovo}>Tentar de novo</button></div></article>
    {/if}
    {#if chat.resposta}
      <article class="msg assistant" in:fly={{ y: 8, duration: tempo('t2') }}>
        {#if chat.resposta.erro}
          <div class="msg-error" in:treme><span>{chat.resposta.erro}</span><button type="button" onclick={tentarDeNovo}>Tentar de novo</button></div>
        {:else}
          {@render quemAjudou(chat.resposta.skills, chat.resposta.agente, chat.resposta.sugestao)}
          {#if !htmlResposta}{@render trabalhando(chat.resposta.status || 'Pensando')}{/if}
          <div class="md" bind:this={respostaMd}></div>
          <!-- depois do texto: o que o Gyde ainda está fazendo (ex.: conferindo o código), para a pessoa saber que não terminou -->
          {#if htmlResposta && chat.resposta.status}<div class="depois" role="status" in:fade={{ duration: tempo('t2') }}>{@render trabalhando(chat.resposta.status)}</div>{/if}
        {/if}
      </article>
    {/if}
  </div>
  {#if temMensagens && longeDoFim}<button type="button" class="ir-fim" onclick={irParaOFim} aria-label="Ir para o fim da conversa" in:abre out:fecha>{@html svgIcone('chevron-down')}</button>{/if}
</section>

{#if apontando}<Apontar {...apontando} onfechar={() => (apontando = null)} />{/if}
