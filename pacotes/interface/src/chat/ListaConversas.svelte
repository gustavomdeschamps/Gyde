<script lang="ts">
  // Lista de conversas da barra lateral, agrupadas por data, com menu (renomear, fixar, exportar, excluir).
  import { icone as svgIcone } from '../icones.ts';
  import { flip } from 'svelte/animate';
  import { fly } from 'svelte/transition';
  import type { TResumoConversa } from '$contratos';
  import { chat, renomear, fixar, excluir, exportar } from './estado.svelte.ts';
  import { toast } from '../util.ts';
  import { abre, fecha, surgir, tempo } from '../movimento.ts';
  import { mensagemDe } from '../api.ts';

  const icone = {
    pontos: svgIcone('ellipsis'),
    fixar: svgIcone('pin'),
    editar: svgIcone('pencil'),
    exportar: svgIcone('share'),
    lixo: svgIcone('trash'),
  };

  function grupo(ts: number) {
    const d = new Date(ts);
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- data temporária só para a conta, não é estado da tela
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const dias = (hoje.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000;
    if (dias <= 0) return 'Hoje';
    if (dias === 1) return 'Ontem';
    if (dias < 7) return 'Últimos 7 dias';
    if (dias < 30) return 'Últimos 30 dias';
    return d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  }
  // nomes dos grupos e conversas numa lista só: quando a conversa muda de grupo (fixar, conversar de novo), a mesma linha
  // anda até o lugar novo
  const linhas = $derived.by(() => {
    const lista: { chave: string; conversa?: TResumoConversa }[] = [];
    let nomeAntes = '';
    for (const c of chat.conversas) {
      const nome = c.pinned ? 'Fixadas' : grupo(c.updated_at);
      if (nome !== nomeAntes) lista.push({ chave: nome });
      nomeAntes = nome;
      lista.push({ chave: c.id, conversa: c });
    }
    return lista;
  });

  // primeira carga: as conversas à vista entram em sequência
  $effect(() => { if (chat.listaCarregada) [...document.querySelectorAll('#convList > div')].slice(0, 14).forEach((linha, i) => surgir(linha, { y: 8, atraso: i * 18 })); });
  // depois, movimento só quando uma conversa entra, sai ou muda de lugar; a busca e "apagar tudo" trocam a lista de uma vez
  let ritmo = 0, quantasAntes = 0;
  $effect.pre(() => {
    ritmo = Math.abs(chat.conversas.length - quantasAntes) > 1 ? 0 : tempo('t2');
    quantasAntes = chat.conversas.length;
  });
  const entra = (el: Element) => fly(el, { x: -14, duration: ritmo });
  const sai = (el: Element) => fly(el, { x: -14, duration: ritmo / 2 });
  // só anda quem está à vista: a lista chega a 500 conversas
  const anda = (el: Element, lugar: { from: DOMRect; to: DOMRect }) =>
    (Math.min(lugar.from.top, lugar.to.top) < innerHeight ? flip(el, lugar, { duration: ritmo }) : { duration: 0 });

  let menu = $state<{ conversa: TResumoConversa; x: number; y: number } | null>(null);
  let renomeando = $state<string | null>(null);
  let novoTitulo = $state('');

  function abrirMenu(e: MouseEvent, c: TResumoConversa) {
    e.stopPropagation();
    if (menu?.conversa.id === c.id) { menu = null; return; }
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    menu = { conversa: c, x: Math.min(r.left, innerWidth - 200), y: Math.min(r.bottom + 4, innerHeight - 190) };
  }
  async function acao(qual: 'renomear' | 'fixar' | 'exportar' | 'excluir') {
    const c = menu!.conversa; menu = null;
    try {
      if (qual === 'renomear') { renomeando = c.id; novoTitulo = c.title; }
      if (qual === 'fixar') await fixar(c);
      if (qual === 'exportar') await exportar(c.id);
      if (qual === 'excluir') await excluir(c);
    } catch (e) { toast(mensagemDe(e)); }
  }
  let terminado = false;
  async function terminarRenomear(salvar: boolean, c: TResumoConversa) {
    if (terminado) return; terminado = true;
    const titulo = novoTitulo.trim();
    renomeando = null;
    if (salvar && titulo && titulo !== c.title) await renomear(c.id, titulo);
    terminado = false;
  }
  const focar = (el: HTMLInputElement) => { el.focus(); el.select(); };
</script>

<svelte:window onclick={() => (menu = null)} onkeydown={(e) => { if (e.key === 'Escape') menu = null; }} />

  {#if !chat.listaCarregada}
    <div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>
  {:else}
    {#if !chat.conversas.length}<p class="empty-list">{chat.busca.trim() ? 'Nenhuma conversa encontrada.' : 'Suas conversas aparecem aqui.'}</p>{/if}
    {#each linhas as { chave, conversa: c } (chave)}
      <div class={c ? 'conv' : 'conv-group'} class:active={c && c.id === chat.convId} in:entra out:sai animate:anda>
        {#if !c}{chave}
        {:else if renomeando === c.id}
          <input class="conv-rename" bind:value={novoTitulo} use:focar aria-label="Novo título"
            onkeydown={(e) => { if (e.key === 'Enter') terminarRenomear(true, c); if (e.key === 'Escape') terminarRenomear(false, c); }}
            onblur={() => terminarRenomear(true, c)}>
        {:else}
          <a href="#/c/{c.id}" title={c.title}>{c.title}</a>
          {#if c.pinned}{@html svgIcone('pin', undefined, 'pin')}{/if}
          <button class="conv-menu-btn" aria-label="Opções da conversa" aria-haspopup="menu" aria-expanded={menu?.conversa.id === c.id} onclick={(e) => abrirMenu(e, c)}>{@html icone.pontos}</button>
        {/if}
      </div>
    {/each}
  {/if}

{#if menu}
  <div class="menu" role="menu" style="top:{menu.y}px;left:{menu.x}px" onclick={(e) => e.stopPropagation()} onkeydown={() => {}} tabindex="-1" in:abre out:fecha>
    <button role="menuitem" onclick={() => acao('renomear')}>{@html icone.editar}Renomear</button>
    <button role="menuitem" onclick={() => acao('fixar')}>{@html icone.fixar}{menu.conversa.pinned ? 'Desafixar' : 'Fixar'}</button>
    <button role="menuitem" onclick={() => acao('exportar')}>{@html icone.exportar}Exportar (.md)</button>
    <button role="menuitem" class="danger" onclick={() => acao('excluir')}>{@html icone.lixo}Excluir</button>
  </div>
{/if}
