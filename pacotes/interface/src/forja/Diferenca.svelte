<script lang="ts">
  // As linhas que saíram, entraram e ficaram iguais numa mudança da Forja.
  import type { Diff } from './estado.ts';
  import { linhasDaMudanca } from './diferencas.ts';
  let { diff }: { diff: Diff } = $props();
  const SINAL = { igual: '  ', menos: '- ', mais: '+ ', nota: '' };
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (rola pelo teclado) -->
<pre class="ag-diff" tabindex="0">{#each linhasDaMudanca(diff) as l}<span class={l.tipo}>{SINAL[l.tipo]}{l.texto}</span>{/each}</pre>
