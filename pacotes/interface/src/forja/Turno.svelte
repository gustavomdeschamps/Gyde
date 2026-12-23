<script lang="ts">
  // Um turno da Forja: o pedido do usuário, a atividade (abre e fecha) e a resposta com o resumo das mudanças.
  import { icone as svgIcone, PENSANDO } from '../icones.ts';
  import { fly } from 'svelte/transition';
  import { tempo, treme } from '../movimento.ts';
  import { ic, verbo, verboFeito } from './icones.ts';
  import { duracao, relogio, type Turno, type EtapaAcao } from './estado.ts';
  import { contarLinhas, mudancasDoArquivo } from './diferencas.ts';
  import Diferenca from './Diferenca.svelte';

  let { turno, agora, urlAnexo, renderMarkdown, onconfirmar, ondesfazer = null, desfeitos = [] }: {
    turno: Turno; agora: number; urlAnexo: (arquivo: string) => string;
    renderMarkdown: (texto: string) => string; onconfirmar: (id: string, aprovado: boolean) => void;
    // só no turno da última tarefa que mudou arquivos (é a que o servidor ainda pode desfazer)
    ondesfazer?: ((caminho: string) => void) | null; desfeitos?: string[];
  } = $props();

  // aberto enquanto trabalha; fecha sozinho quando termina (dá para abrir de novo)
  let abertoManual = $state<boolean | null>(null);
  const aberto = $derived(abertoManual ?? !turno.fim);

  const alvo = (a: EtapaAcao) => {
    const x = a.args;
    if (a.nome === 'executar') return String(x.comando ?? '');
    if (a.nome === 'buscar') return `"${String(x.texto ?? '')}"`;
    const c = String(x.caminho ?? '');
    return !c || c === '.' || c === './' ? 'a pasta do projeto' : c;
  };
  const icone = (nome: string) => ic[nome === 'apagar' ? 'lixo' : nome] ?? ic.executar;
  let vendo = $state<string | null>(null); // arquivo do resumo com a mudança aberta
  const rotulo = $derived(!turno.fim ? 'Trabalhando' : turno.fim.estado === 'ok' ? 'Trabalhou' : turno.fim.estado === 'parado' ? 'Parado' : 'Não terminou');
</script>

<!-- só o turno que está começando entra com movimento; o histórico aparece inteiro -->
<div class="msg user" in:fly={{ y: 18, duration: turno.fim ? 0 : tempo('t2') }}>
  {#if turno.anexos.length}
    <div class="forja-anexos-msg">
      {#each turno.anexos as a (a.id)}
        {#if a.tipo === 'imagem'}
          <a href={urlAnexo(a.arquivo)} target="_blank" rel="noopener" class="forja-anexo-img" title={a.nome}><img src={urlAnexo(a.arquivo)} alt={a.nome} loading="lazy"></a>
        {:else}
          <span class="forja-anexo-arq" title={a.nome}>{@html ic.ler}{a.nome}</span>
        {/if}
      {/each}
    </div>
  {/if}
  {#if turno.texto}<div class="bubble">{turno.texto}</div>{/if}
</div>

<div class="msg assistant forja-turno" in:fly={{ y: 8, duration: turno.fim ? 0 : tempo('t2') }} class:trabalhando={!turno.fim} class:fechado={!aberto} class:sem-atividade={turno.fim && !turno.fim.acoes}>
  <button type="button" class="forja-cab" aria-expanded={aberto} onclick={() => (abertoManual = !aberto)}>
    <span class="forja-marca">{@html ic.forja}</span>
    <span class="forja-status">
      <b>{rotulo}</b>
      {#if turno.fim}por {duracao(turno.fim.duracaoMs)}{:else}<span class="forja-tempo">{relogio(agora - turno.inicio)}</span>{/if}
    </span>
    {#if turno.fim}
      <span class="forja-chips">
        {#if turno.fim.acoes}<span>{turno.fim.acoes} {turno.fim.acoes === 1 ? 'ação' : 'ações'}</span>{/if}
        {#if turno.fim.arquivos}<span>{turno.fim.arquivos} {turno.fim.arquivos === 1 ? 'arquivo alterado' : 'arquivos alterados'}</span>{/if}
        {#if turno.fim.comandos}<span>{turno.fim.comandos} {turno.fim.comandos === 1 ? 'comando' : 'comandos'}</span>{/if}
      </span>
    {:else}<span class="forja-chips"></span>{/if}
    <span class="forja-seta">{@html ic.seta}</span>
  </button>

  <div class="forja-atividade"><div class="forja-passos">
    {#each turno.etapas as e, i (i)}
      {#if e.tipo === 'acao'}
        <div class="ag-passo" in:fly={{ y: 8, duration: tempo('t2') }} class:rodando={e.estado === 'rodando'} class:ok={e.estado === 'ok'} class:falhou={e.estado === 'falhou'} data-nome={e.nome}>
          <div class="ag-cab">
            <span class="ag-ic">{@html icone(e.nome)}</span>
            <span class="ag-tit"><b>{(e.estado === 'ok' ? verboFeito : verbo)[e.nome] || e.nome}</b> <code>{alvo(e)}</code></span>
            <span class="ag-estado">{@html e.estado === 'ok' ? svgIcone('check', 'Feito') : e.estado === 'falhou' ? svgIcone('x', 'Falhou') : e.estado === 'interrompido' ? svgIcone('pause', 'Interrompido') : ''}</span>
          </div>
          {#if e.pensamento}<p class="ag-pens">{e.pensamento}</p>{/if}
          {#if e.estado !== 'rodando' && e.estado !== 'interrompido'}
            {#if e.diff?.antes !== undefined}
              <details><summary>Ver a mudança</summary><Diferenca diff={e.diff} /></details>
            {:else if e.diff?.novo !== undefined}
              <details><summary>{e.diff.criado ? 'Arquivo criado' : 'Arquivo reescrito'}</summary><Diferenca diff={e.diff} /></details>
            {:else}
              <details open={e.estado === 'falhou'}><summary>{e.resumo || (e.estado === 'ok' ? 'Pronto' : 'Falhou')}</summary><pre class="ag-saida">{e.saida}</pre></details>
            {/if}
          {/if}
        </div>
      {:else if e.tipo === 'revisao'}
        <p class="forja-revisao">{e.problemas ? `Outro modelo leu as mudanças e apontou ${e.problemas === 1 ? '1 ponto para conferir' : `${e.problemas} pontos para conferir`}.` : 'Outro modelo leu as mudanças e não apontou problemas.'}</p>
      {:else}
        <div class="forja-confirmar" class:aprovado={e.resposta === true} class:recusado={e.resposta === false} class:forja-plano={e.plano} role="group" aria-label={e.plano ? 'Plano da Forja' : 'Confirmação'}>
          <span class="forja-confirmar-ic">{@html ic.escudo}</span>
          {#if e.plano}
            <div><b>Plano da Forja</b><small>É uma tarefa grande: confira antes de ela mexer nos arquivos.</small>
              <ol>{#each e.plano as etapa}<li>{etapa}</li>{/each}</ol></div>
          {:else}
            <div><b>A Forja quer: {e.acao}</b><small>Precisa da sua autorização porque {e.motivo}.</small></div>
          {/if}
          <div class="forja-confirmar-botoes">
            {#if e.resposta === true}<span class="forja-confirmar-estado">{@html svgIcone('check')}{e.plano ? 'Plano aprovado' : 'Permitido'}</span>
            {:else if e.resposta === false}<span class="forja-confirmar-estado">{@html svgIcone('x')}{e.plano ? 'Plano recusado' : 'Não permitido'}</span>
            {:else if e.aoVivo}
              <button type="button" class="btn small" onclick={() => onconfirmar(e.id, false)}>{e.plano ? 'Não seguir' : 'Não permitir'}</button>
              <button type="button" class="btn primary small" onclick={() => onconfirmar(e.id, true)}>{e.plano ? 'Seguir o plano' : 'Permitir'}</button>
            {:else}<span class="forja-confirmar-estado">sem resposta</span>{/if}
          </div>
        </div>
      {/if}
    {/each}
    {#if turno.pensando}<div class="ag-pensando">{@html PENSANDO}pensando</div>{/if}
  </div></div>

  <div class="forja-resposta md">
    {#if turno.fim?.estado === 'ok'}
      {#if turno.fim.mudancas && (turno.fim.mudancas.criados.length || turno.fim.mudancas.modificados.length || turno.fim.mudancas.apagados.length || turno.fim.mudancas.comandos.length)}
        {@const m = turno.fim.mudancas}
        <div class="forja-resumo" aria-label="Resumo das mudanças">
          {#each [['Criados', 'criados', m.criados], ['Alterados', 'alterados', m.modificados], ['Apagados', 'apagados', m.apagados]] as [rot, cls, itens]}
            {#if (itens as string[]).length}<div class="forja-mud {cls}"><b>{rot}</b>{#each itens as string[] as f}{@const mudancas = mudancasDoArquivo(turno.etapas, f)}{@const conta = contarLinhas(mudancas)}<span class="forja-arq">
              {#if mudancas.length}<button type="button" class="forja-ver" aria-expanded={vendo === f} title="Ver o que mudou em {f}" onclick={() => (vendo = vendo === f ? null : f)}><code class:desfeito={desfeitos.includes(f)}>{f}</code>{#if conta}<span class="forja-conta"><span class="sr-only">{conta.mais} linhas a mais, {conta.menos} a menos</span><i class="mais" aria-hidden="true">+{conta.mais}</i><i class="menos" aria-hidden="true">−{conta.menos}</i></span>{/if}{@html ic.baixo}</button>
              {:else}<code class:desfeito={desfeitos.includes(f)}>{f}</code>{/if}{#if desfeitos.includes(f)}<small>desfeito</small>{:else if ondesfazer}<button type="button" class="forja-desfazer-arq" aria-label="Desfazer a mudança em {f}" title="Volta {f} ao que era antes desta tarefa" onclick={() => ondesfazer(f)}>{@html svgIcone('undo-2')}</button>{/if}</span>{/each}</div>{/if}
          {/each}
          {#if vendo}<div class="forja-vendo" role="region" aria-label="Mudanças em {vendo}">{#each mudancasDoArquivo(turno.etapas, vendo) as d}<Diferenca diff={d} />{/each}</div>{/if}
          {#if m.comandos.length}<div class="forja-mud comandos"><b>Comandos</b>{#each m.comandos as c}<code class={c.ok ? 'ok' : 'falhou'}>{@html svgIcone(c.ok ? 'check' : 'x', c.ok ? 'Deu certo' : 'Falhou')}{c.comando}</code>{/each}</div>{/if}
        </div>
      {/if}
      {@html renderMarkdown(turno.fim.texto)}
      <!-- conferido pelo Gyde, não pelo modelo: a mudança foi verificada? a resposta afirma algo que não aconteceu? -->
      {#if turno.fim.verificacao && turno.fim.verificacao.estado !== 'sem-mudanca'}
        <p class="forja-verificacao {turno.fim.verificacao.estado}">{@html svgIcone(turno.fim.verificacao.estado === 'verificado' ? 'check' : turno.fim.verificacao.estado === 'falhou' ? 'x' : 'circle-alert')}<span>{turno.fim.verificacao.texto.replaceAll('`', '')}</span></p>
      {/if}
      {#each turno.fim.avisos ?? [] as aviso}<p class="forja-verificacao aviso" role="note">{@html svgIcone('circle-alert')}<span>Conferido pelo Gyde: {aviso}</span></p>{/each}
    {:else if turno.fim}
      <p class="msg-error" in:treme>{turno.fim.texto}</p>
    {/if}
  </div>
</div>
