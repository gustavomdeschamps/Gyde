<script lang="ts">
  // Configurações > Conectar IA: para quem nunca viu uma chave de API. Uma chave grátis basta; o Groq é opcional.
  // A chave colada é testada de verdade antes de salvar e nunca volta para a tela. O FreeLLMAPI fica em "Avançado".
  import { icone as svgIcone } from '../icones.ts';
  import * as C from '$contratos';
  import type { TConexoes } from '$contratos';
  import { pedir, enviar, corpo, mensagemDe } from '../api.ts';

  type Provedor = TConexoes['provedores'][number];
  let { toast, aoMudar }: { toast: (t: string) => void; aoMudar: () => void } = $props();
  let dados = $state<TConexoes | null>(null);
  let erro = $state('');
  const campo = $state<Record<string, string>>({});
  const resultado = $state<Record<string, { ok: boolean; texto: string } | undefined>>({});
  const testando = $state<Record<string, boolean>>({});
  const outra = $state<Record<string, boolean>>({}); // campo para colar mais uma chave da mesma empresa
  let chaveFree = $state('');
  let salvandoFree = $state(false);

  const iniciais = $derived(dados?.provedores.filter((p) => p.papel === 'inicial') ?? []);
  const opcionais = $derived(dados?.provedores.filter((p) => p.papel === 'opcional') ?? []);
  const algumConectado = $derived(Boolean(dados?.provedores.some((p) => p.conectado) || dados?.freellmapi));

  pedir('/api/ia/conexoes', C.Conexoes).then((d) => { dados = d; }).catch((e) => { erro = mensagemDe(e); });

  async function testar(id: string) {
    testando[id] = true;
    resultado[id] = undefined;
    try {
      const r = C.ResultadoTesteChave.parse(await enviar(`/api/ia/conexoes/${id}/testar`, corpo({ chave: campo[id] ?? '' })));
      resultado[id] = { ok: r.ok, texto: r.mensagem };
      dados = r.conexoes;
      if (r.ok) { campo[id] = ''; outra[id] = false; aoMudar(); } // a chave sai do campo assim que é salva
    } catch (e) { resultado[id] = { ok: false, texto: mensagemDe(e) }; }
    testando[id] = false;
  }
  async function desconectar({ id, artigo, chaves }: Provedor) {
    if (!confirm(`Desconectar ${artigo}? ${chaves > 1 ? `As ${chaves} chaves são apagadas` : 'A chave é apagada'} deste computador.`)) return;
    try { dados = C.Conexoes.parse(await enviar(`/api/ia/conexoes/${id}`, { method: 'DELETE' })); resultado[id] = undefined; outra[id] = false; aoMudar(); } catch (e) { toast(mensagemDe(e)); }
  }
  // "São 3 chaves salvas neste computador: uma em uso, 1 de reserva e 1 recusada."
  function guardadas({ chaves, recusadas }: Provedor): string {
    if (chaves === 1) return 'A chave está salva neste computador. Por segurança, ela não aparece mais aqui.';
    const reserva = chaves - recusadas - 1;
    const partes = ['uma em uso', reserva > 0 ? `${reserva} de reserva` : '', recusadas ? `${recusadas} ${recusadas === 1 ? 'recusada' : 'recusadas'}` : ''].filter(Boolean);
    return `São ${chaves} chaves salvas neste computador: ${new Intl.ListFormat('pt-BR').format(partes)}. Por segurança, elas não aparecem mais aqui.`;
  }
  async function salvarFree(e: SubmitEvent) {
    e.preventDefault();
    salvandoFree = true;
    try {
      await enviar('/api/config/chave-freellmapi', { method: 'PUT', body: JSON.stringify({ chave: chaveFree }) });
      chaveFree = '';
      dados = await pedir('/api/ia/conexoes', C.Conexoes);
      toast('Chave do FreeLLMAPI salva neste computador');
      aoMudar();
    } catch (err) { toast(mensagemDe(err)); }
    salvandoFree = false;
  }
</script>

{#snippet colar(p: Provedor)}
  <ol class="conexao-passos">
    <li><a href={p.linkChave} target="_blank" rel="noopener noreferrer">Abra o site {p.de}{@html svgIcone('external-link', undefined, 'icone-link')}<span class="sr-only"> (abre em outra aba)</span></a> e entre na sua conta (ou crie uma, é grátis).</li>
    <li>Clique para criar uma chave e copie o código que aparecer{#if p.prefixo}{' '}(ele começa com <code>{p.prefixo}</code>){/if}.</li>
    <li>Cole a chave aqui embaixo e clique em <b>Testar chave</b>.</li>
  </ol>
  <form class="conexao-campo" onsubmit={(e) => { e.preventDefault(); testar(p.id); }}>
    <input type="password" autocomplete="off" spellcheck="false" aria-label="Chave {p.de}" placeholder={p.prefixo ? `${p.prefixo}…` : 'cole a chave aqui'} bind:value={campo[p.id]}>
    <button class="btn small primary" disabled={!campo[p.id]?.trim() || testando[p.id]}>{testando[p.id] ? 'Testando…' : 'Testar chave'}</button>
  </form>
{/snippet}

{#snippet cartao(p: Provedor)}
  {@const semChaveBoa = p.conectado && p.recusadas === p.chaves}
  <article class="conexao" class:conectada={p.conectado && !semChaveBoa} aria-labelledby="conexao-{p.id}">
    <header class="conexao-topo">
      <h3 id="conexao-{p.id}">{p.nome}</h3>
      {#if semChaveBoa}<span class="conexao-selo recusada">{@html svgIcone('circle-x')}Chave recusada</span>
      {:else if p.conectado}<span class="conexao-selo">{@html svgIcone('circle-check')}Conectado</span>{/if}
    </header>
    <p class="conexao-desc">{p.descricao}</p>
    {#each p.avisos as aviso}<p class="conexao-aviso">{aviso}</p>{/each}
    {#if p.conectado}
      <p class="config-nota">{semChaveBoa ? `Na última vez, a empresa recusou ${p.chaves > 1 ? `as ${p.chaves} chaves salvas` : 'a chave salva'}. Crie uma nova e cole aqui embaixo.` : guardadas(p)}</p>
      <div class="conexao-botoes">
        <button type="button" class="btn small" disabled={testando[p.id]} onclick={() => { campo[p.id] = ''; testar(p.id); }}>{testando[p.id] ? 'Testando…' : 'Testar de novo'}</button>
        {#if !semChaveBoa}<button type="button" class="btn small ghost" aria-expanded={Boolean(outra[p.id])} onclick={() => { outra[p.id] = !outra[p.id]; }}>Chave de reserva</button>{/if}
        <button type="button" class="btn small ghost" onclick={() => desconectar(p)}>Desconectar</button>
      </div>
      {#if outra[p.id] && !semChaveBoa}<p class="config-nota">A reserva só entra se a empresa recusar a chave em uso. Ela não aumenta o seu limite grátis.</p>{/if}
    {/if}
    {#if !p.conectado || semChaveBoa || outra[p.id]}{@render colar(p)}{/if}
    {#if resultado[p.id]}
      <p class="conexao-resultado" class:ok={resultado[p.id]?.ok} role="status">{@html svgIcone(resultado[p.id]?.ok ? 'circle-check' : 'circle-x')}{resultado[p.id]?.texto}</p>
    {/if}
  </article>
{/snippet}

<div class="conectar">
  {#if erro}<p class="msg-error">{erro}</p>{/if}
  {#if dados}
    <p class="conectar-intro">O Gyde usa inteligência artificial grátis de outras empresas. Para isso, ele precisa de uma <b>chave</b>: um código que a empresa dá de graça, parecido com uma senha, só que para programas. Você cria a chave no site da empresa, copia e cola aqui.</p>
    <p class="conexao-aviso idade" role="note">{dados.avisoIdade}</p>

    <h3 class="conectar-titulo">{algumConectado ? 'Suas chaves' : 'Escolha uma chave para começar'}</h3>
    <p class="config-nota">Uma chave já basta. Escolha a que preferir.</p>
    <div class="conectar-grade">{#each iniciais as p (p.id)}{@render cartao(p)}{/each}</div>

    <h3 class="conectar-titulo">Opcional</h3>
    <div class="conectar-grade">{#each opcionais as p (p.id)}{@render cartao(p)}{/each}</div>

    <details class="conectar-avancado">
      <summary>Avançado: FreeLLMAPI</summary>
      <p class="config-nota">Para quem já usa o FreeLLMAPI, um programa que junta várias chaves num lugar só. Não é preciso para usar o Gyde.</p>
      <form class="config-linha config-chave" onsubmit={salvarFree}>
        <div><b>Chave do FreeLLMAPI</b><small>{dados.freellmapi ? 'Configurada neste computador. Para trocar, cole a nova.' : 'No ícone do FreeLLMAPI na bandeja, clique em "Copy Key" e cole aqui.'}</small></div>
        <span class="config-chave-campo">
          <input type="password" autocomplete="off" spellcheck="false" placeholder={dados.freellmapi ? '••••••••' : 'freellmapi-…'} aria-label="Chave do FreeLLMAPI" bind:value={chaveFree}>
          <button class="btn small primary" disabled={!chaveFree.trim() || salvandoFree}>Salvar</button>
        </span>
      </form>
    </details>
  {:else if !erro}<p class="config-nota">Carregando…</p>{/if}
</div>
