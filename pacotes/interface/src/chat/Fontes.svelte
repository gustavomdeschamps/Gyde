<script lang="ts">
  // Embaixo de uma resposta com pesquisa: as páginas lidas e a conferência de cada afirmação (ia/conferir-fontes.ts).
  // Diz só o que foi conferido: se a página sustenta a afirmação, não se a página está certa.
  import type { TPesquisa } from '$contratos';
  import { icone } from '../icones.ts';
  import { nomeModelo } from '../config/uso.svelte.ts';

  let { pesquisa }: { pesquisa: TPesquisa } = $props();
  const ROTULO = { confirma: 'A fonte confirma', nao_confirma: 'A fonte não confirma', sem_fonte: 'Sem fonte' } as const;
  const ICONE = { confirma: 'circle-check', nao_confirma: 'triangle-alert', sem_fonte: 'circle-question-mark' } as const;
  const conta = (s: keyof typeof ROTULO) => pesquisa.afirmacoes.filter((a) => a.situacao === s).length;
  const confirmadas = $derived(conta('confirma'));
  const resto = $derived(pesquisa.afirmacoes.length - confirmadas);
  const fonte = (id: number | null) => pesquisa.fontes.find((f) => f.id === id);
  const dominio = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
</script>

<section class="fontes" aria-label="Fontes da resposta">
  <p class="fontes-titulo">{pesquisa.onde === 'wikipedia' ? 'Páginas lidas (só Wikipédia: a busca na internet não estava disponível)' : 'Páginas lidas'}</p>
  <ol class="fontes-lista">
    {#each pesquisa.fontes as f (f.id)}<li><span class="cita">{f.id}</span><a href={f.url} target="_blank" rel="noopener noreferrer">{f.titulo}</a> <small>{dominio(f.url)}</small></li>{/each}
  </ol>
  {#if pesquisa.afirmacoes.length}
    <details class="conferencia" open={resto > 0}>
      <summary>{@html icone(resto ? 'triangle-alert' : 'circle-check')}<span>{confirmadas} de {pesquisa.afirmacoes.length} {pesquisa.afirmacoes.length === 1 ? 'afirmação confirmada' : 'afirmações confirmadas'} pelas fontes</span></summary>
      <ul>
        {#each pesquisa.afirmacoes as a}
          <li class={a.situacao}>
            <span class="selo">{@html icone(ICONE[a.situacao])}{ROTULO[a.situacao]}</span>
            <span>{a.texto}</span>
            {#if a.trecho && fonte(a.fonte)}<blockquote>{a.trecho} <a class="cita" href={fonte(a.fonte)!.url} target="_blank" rel="noopener noreferrer" aria-label="Abrir a página {a.fonte}">{a.fonte}</a></blockquote>{/if}
          </li>
        {/each}
      </ul>
      <p class="fontes-nota">{#if pesquisa.conferidaPor}Quem conferiu foi outro modelo ({nomeModelo(pesquisa.conferidaPor)}), comparando cada afirmação com o trecho da página. A conferência não diz se a página está certa, e também pode errar.{:else}O Gyde não achou estas afirmações nas páginas que leu. Isso não quer dizer que estejam erradas, mas confira antes de usar.{/if}</p>
    </details>
  {:else}
    <p class="fontes-nota">Não deu para conferir as afirmações com um segundo modelo desta vez. Abra as páginas antes de confiar.</p>
  {/if}
</section>
