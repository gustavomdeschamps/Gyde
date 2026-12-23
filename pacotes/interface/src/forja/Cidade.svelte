<script lang="ts">
  // Cidade do código: a pasta conectada como cidade (pasta = bairro, arquivo = prédio, altura = tamanho,
  // vermelho = mais alterado no git). Duas formas de ver: a cidade em 3D (o Three.js só é baixado quando ela abre)
  // e a lista em texto, que funciona sem 3D e é a alternativa acessível.
  import { icone as svgIcone } from '../icones.ts';
  import { untrack } from 'svelte';
  import * as C from '$contratos';
  import type { TCidade, TPredio } from '$contratos';
  import { pedir, mensagemDe } from '../api.ts';
  import { bairroDe, nomeDe, calorDe, faroisDe } from './cidade-comum.ts';
  import { PEDIDO_PRINCIPAL, pedidosDoArquivo } from './pedidos.ts';
  import type { Cidade3D } from './cidade3d.ts';
  import { ouvirCidade, type SinalCidade } from './sinais-cidade.ts';
  import SaudeProjeto from './SaudeProjeto.svelte';

  // segundoPlano: o Ao vivo está aberto ao lado; a cena 3D só desenha quando algo muda (poupa a placa de vídeo)
  // onpedirForja: escreve um pedido sobre o arquivo no campo da Forja (não envia: quem envia é a pessoa)
  let { id, segundoPlano = false, onpedirForja }: { id: string; segundoPlano?: boolean; onpedirForja?: (texto: string) => void } = $props();

  let cidade = $state<TCidade | null>(null);
  let erro = $state('');
  let carregando = $state(false);
  let ordem = $state<'nome' | 'tamanho' | 'mudancas'>('mudancas');
  let filtro = $state('');
  // forma de ver escolhida (fica salva neste navegador)
  const modoSalvo = (() => { try { return localStorage.getItem('cidadeModo') === 'lista' ? 'lista' : '3d'; } catch { return '3d'; } })();
  let modo = $state<'3d' | 'lista'>(modoSalvo);
  function trocarModo(m: '3d' | 'lista') { modo = m; try { localStorage.setItem('cidadeModo', m); } catch { /* sem storage */ } }
  let caixa: HTMLElement | undefined = $state();
  let estado3d = $state<'carregando' | 'pronto' | 'falhou'>('carregando');
  let dica = $state<{ p: TPredio; x: number; y: number } | null>(null);
  let escolhido = $state<TPredio | null>(null);
  let cena: Cidade3D | null = null;
  // busca dentro da cidade (escurece o resto)
  let busca3d = $state('');
  let achados = $state<number | null>(null);
  let aviso3d = $state<{ texto: string; grave: boolean } | null>(null);
  // o que a Forja está fazendo agora (aparece no HUD enquanto o prédio pisca)
  const VERBO = { ler: 'lendo', editar: 'editando', criar: 'criando', apagar: 'apagando' } as const;
  let atividade = $state<(SinalCidade & { existe: boolean }) | null>(null);
  let tempoAtividade: ReturnType<typeof setTimeout> | undefined;
  // diagnóstico para colar no chat (placa, qualidade, formatos, checagens e erros; nada pessoal)
  let erro3d = '';
  let copiado = $state(false);
  async function copiarDiagnostico() {
    const texto = cena?.diagnostico() ?? `Gyde · Cidade 3D · diagnóstico\nA cena 3D não abriu: ${erro3d || 'ainda carregando'}`;
    try { await navigator.clipboard.writeText(texto); }
    catch {
      const t = document.createElement('textarea'); t.value = texto; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
    }
    copiado = true; setTimeout(() => { copiado = false; }, 2500);
  }
  function fecharCartao() { escolhido = null; cena?.selecionar(null); }
  // ruas de dependência: todas, fracas, quando ligado (fica salvo neste navegador); as do escolhido aparecem sempre
  let verDependencias = $state((() => { try { return localStorage.getItem('cidadeDependencias') === '1'; } catch { return false; } })());
  function trocarDependencias() { verDependencias = !verDependencias; try { localStorage.setItem('cidadeDependencias', verDependencias ? '1' : '0'); } catch { /* sem storage */ } }
  $effect(() => { const v = verDependencias; if (cena && estado3d === 'pronto') cena.mostrarDependencias(v); });
  // o que o arquivo escolhido importa e quem usa ele
  const ligacoes = $derived.by(() => {
    if (!cidade || !escolhido) return null;
    const i = cidade.arquivos.findIndex((a) => a.caminho === escolhido!.caminho);
    return {
      importa: cidade.ruas.filter(([de]) => de === i).map(([, para]) => cidade!.arquivos[para]!.caminho),
      usadoPor: cidade.ruas.filter(([, para]) => para === i).map(([de]) => cidade!.arquivos[de]!.caminho),
    };
  });
  // "ver na cidade" (painel de saúde): abre a 3D no prédio, ou filtra a lista pelo nome
  function verNaCidade(caminho: string) {
    const p = cidade?.arquivos.find((a) => a.caminho === caminho);
    if (!p) return;
    if (modo === '3d' && cena) { escolhido = p; cena.selecionar(caminho); cena.focar(caminho); }
    else { filtro = nomeDe(caminho); }
  }
  $effect(() => { const t = busca3d; if (cena && estado3d === 'pronto') achados = t.trim() ? cena.filtrar(t) : (cena.filtrar(''), null); });

  async function carregar() {
    carregando = true; erro = '';
    try { cidade = await pedir(`/api/codigo/sessoes/${id}/cidade`, C.Cidade); } catch (e) { erro = mensagemDe(e); }
    carregando = false;
  }
  $effect(() => { void id; cidade = null; escolhido = null; carregar(); });

  // monta a cena 3D quando a aba está em 3D e os dados chegaram; desmonta ao sair (libera a placa de vídeo)
  $effect(() => {
    if (modo !== '3d' || !cidade || !caixa) return;
    const dados = cidade, alvo = caixa;
    let cancelado = false;
    estado3d = 'carregando';
    import('./cidade3d.ts').then(({ criarCidade3D }) => {
      if (cancelado) return;
      cena = criarCidade3D(alvo, dados.arquivos, {
        aoEscolher: (p) => { escolhido = p; dica = null; },
        aoPassar: (p, x, y) => { dica = p ? { p, x, y } : null; },
        aoAviso: (texto, grave) => { aviso3d = { texto, grave }; },
        ruas: dados.ruas,
      });
      cena.mostrarDependencias(untrack(() => verDependencias));
      if (escolhido) cena.selecionar(escolhido.caminho);
      const agora = Date.now(); // o que a Forja fez enquanto a cena carregava acende agora
      for (const p of pendentes.splice(0)) if (agora - p.em < 15_000) cena.reagir(p.sinal);
      estado3d = 'pronto';
    }).catch((e: unknown) => { erro3d = String((e as Error)?.message ?? e).slice(0, 300); if (!cancelado) estado3d = 'falhou'; });
    return () => { cancelado = true; cena?.destruir(); cena = null; dica = null; aviso3d = null; };
  });
  $effect(() => { const p = segundoPlano; if (estado3d === 'pronto') cena?.pausar(p); });
  // a Forja mexeu num arquivo: o prédio acende na cidade e o HUD diz o quê
  // Se a cena 3D ainda está carregando (computador lento), o HUD mostra na hora e o prédio acende quando ela ficar pronta.
  let pendentes: { sinal: SinalCidade; em: number }[] = [];
  let semMapa: { sinal: SinalCidade; em: number }[] = []; // sinais que chegaram antes do mapa da pasta
  const semBarra = (c: string) => c.replaceAll('\\', '/').replace(/^(\.\/)+/, '').replace(/\/+$/, '');
  // Se o mapa da pasta ainda não chegou (git lento), o sinal também espera e aparece quando ele chegar.
  // As últimas atividades ficam gravadas na seção (data-atividades): o HUD some depois de 4,5 s, mas o registro não.
  let atividades = $state<string[]>([]);
  const existeNaCidade = (sinal: SinalCidade) => sinal.tipo === 'criar' || Boolean(cidade?.arquivos.some((a) => semBarra(a.caminho) === semBarra(sinal.caminho)));
  function mostrarAtividade(sinal: SinalCidade, existe: boolean) {
    atividade = { ...sinal, existe };
    atividades = [...atividades, `${VERBO[sinal.tipo]} ${sinal.caminho}${existe ? '' : ' (fora da cidade)'}`].slice(-12);
    clearTimeout(tempoAtividade);
    tempoAtividade = setTimeout(() => { atividade = null; }, 4500);
  }
  // ouvirCidade entrega na hora os avisos recentes, que leem e mudam o estado daqui: sem o untrack, o efeito chamaria a si mesmo
  $effect(() => { void modo; return untrack(() => ouvirCidade((sinal) => {
    if (modo !== '3d') return;
    if (cena) { mostrarAtividade(sinal, cena.reagir(sinal)); return; }
    pendentes = [...pendentes, { sinal, em: Date.now() }].slice(-20);
    if (cidade) mostrarAtividade(sinal, existeNaCidade(sinal));
    else semMapa = [...semMapa, { sinal, em: Date.now() }].slice(-20);
  })); });
  // o mapa chegou depois dos sinais: registra todos e o HUD mostra o mais recente (o prédio acende quando a cena 3D ficar pronta)
  $effect(() => {
    if (!cidade) return;
    untrack(() => {
      const agora = Date.now();
      for (const p of semMapa.splice(0)) if (agora - p.em < 15_000) mostrarAtividade(p.sinal, existeNaCidade(p.sinal));
    });
  });
  const numero = (n: number) => n.toLocaleString('pt-BR');
  const data = (ms: number | null) => (ms == null ? '' : new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }));
  const tamanhoTexto = (p: TPredio) => (p.binario ? `${Math.max(1, Math.round(p.bytes / 1024))} KB (arquivo binário)` : `${numero(p.linhas)} ${p.linhas === 1 ? 'linha' : 'linhas'}`);
  const farois = $derived(faroisDe(cidade?.arquivos ?? []));
  const maxMudancas = $derived(Math.max(1, ...(cidade?.arquivos.map((a) => a.mudancas) ?? [1])));
  // mesma escala de calor da cidade 3D: 0 = nunca mudou, 1 = o mais alterado
  const calor = (p: TPredio) => calorDe(p.mudancas, maxMudancas);

  const comparar = (a: TPredio, b: TPredio) => ordem === 'nome' ? a.caminho.localeCompare(b.caminho)
    : ordem === 'tamanho' ? (b.linhas || b.bytes / 40) - (a.linhas || a.bytes / 40) : b.mudancas - a.mudancas || a.caminho.localeCompare(b.caminho);
  // bairros (pastas) com seus prédios; os bairros seguem a mesma ordem escolhida (pelo total do bairro)
  const bairros = $derived.by(() => {
    if (!cidade) return [];
    const termo = filtro.trim().toLowerCase();
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- mapa temporário, só para agrupar dentro deste cálculo
    const grupos = new Map<string, TPredio[]>();
    for (const a of cidade.arquivos) {
      if (termo && !a.caminho.toLowerCase().includes(termo)) continue;
      const b = bairroDe(a.caminho);
      (grupos.get(b) ?? grupos.set(b, []).get(b)!).push(a);
    }
    const lista = [...grupos].map(([nome, arquivos]) => ({ nome, arquivos: arquivos.sort(comparar),
      linhas: arquivos.reduce((n, a) => n + a.linhas, 0), mudancas: arquivos.reduce((n, a) => n + a.mudancas, 0) }));
    return lista.sort((a, b) => ordem === 'nome' ? a.nome.localeCompare(b.nome) : ordem === 'tamanho' ? b.linhas - a.linhas : b.mudancas - a.mudancas || a.nome.localeCompare(b.nome));
  });
  const mostrados = $derived(bairros.reduce((n, b) => n + b.arquivos.length, 0));
</script>

<section class="cidade" aria-labelledby="cidadeTitulo" data-atividades={atividades.join(' | ')}>
  <header class="cidade-topo">
    <div>
      <h2 id="cidadeTitulo">Cidade do código</h2>
      <p class="cidade-legenda">Cada pasta é um bairro e cada arquivo é um prédio. Quanto maior o arquivo, mais alto o prédio; quanto mais vezes ele mudou no git, mais vermelho.</p>
    </div>
    <div class="cidade-botoes">
      <div class="cidade-modo" role="group" aria-label="Forma de ver">
        <button type="button" aria-pressed={modo === '3d'} onclick={() => trocarModo('3d')}>Cidade 3D</button>
        <button type="button" aria-pressed={modo === 'lista'} onclick={() => trocarModo('lista')}>Lista</button>
      </div>
      <button type="button" class="btn small ghost" disabled={carregando} onclick={carregar}>{carregando ? 'Lendo a pasta…' : 'Atualizar'}</button>
    </div>
  </header>

  {#if erro}<p class="msg-error" role="alert">{erro}</p>
  {:else if !cidade}<p class="cidade-info" role="status">Lendo a pasta do projeto…</p>
  {:else}
    <p class="cidade-resumo" class:sr-only={modo === '3d'} role="status">
      {numero(cidade.arquivos.length)} {cidade.arquivos.length === 1 ? 'prédio' : 'prédios'} em {numero(new Set(cidade.arquivos.map((a) => bairroDe(a.caminho))).size)} bairros.
      {#if cidade.git.ativo}{cidade.git.commits === 1 ? 'Mudanças contadas no único commit.' : `Mudanças contadas nos últimos ${numero(cidade.git.commits)} commits.`}{:else}Esta pasta não usa git, então todos os prédios ficam sem cor de mudança.{/if}
    </p>
    {#if cidade.cortados > 0}
      <p class="cidade-aviso">O projeto tem {numero(cidade.total)} arquivos. Para a cidade não ficar pesada, aparecem os {numero(cidade.limite)} mais alterados e maiores; {numero(cidade.cortados)} ficaram de fora.</p>
    {/if}
    {#if cidade.incompleta}<p class="cidade-aviso">A pasta é muito grande: a leitura parou antes do fim, então alguns arquivos não foram vistos.</p>{/if}
    <SaudeProjeto {cidade} onver={verNaCidade} {onpedirForja} />

    {#if modo === '3d'}
      <div class="cidade-palco">
        <div class="cidade-3d" bind:this={caixa} role="img" aria-label="Cidade em 3D com {cidade.arquivos.length} prédios. Para ler os mesmos dados em texto, use o botão Lista."></div>
        {#if estado3d === 'carregando'}
          <p class="cidade-palco-info" role="status">Montando a cidade…</p>
          {#if atividade}<p class="cidade-vidro cidade-atividade tipo-{atividade.tipo}" role="status"><i aria-hidden="true"></i>Forja {VERBO[atividade.tipo]} <code>{atividade.caminho}</code></p>{/if}
        {/if}
        {#if estado3d === 'falhou'}
          <div class="cidade-palco-info" role="alert"><p>Este computador não conseguiu desenhar a cidade em 3D.</p><button type="button" class="btn small primary" onclick={() => trocarModo('lista')}>Ver como lista</button></div>
        {/if}
        {#if estado3d === 'pronto'}
          <div class="cidade-hud">
            <span class="cidade-vidro cidade-numeros"><b>{numero(cidade.arquivos.length)}</b> prédios <span aria-hidden="true">·</span> <b>{numero(new Set(cidade.arquivos.map((a) => bairroDe(a.caminho))).size)}</b> bairros{#if cidade.git.ativo}<span class="cidade-hud-extra">{' '}<span aria-hidden="true">·</span>{' '}<b>{numero(cidade.git.commits)}</b> {cidade.git.commits === 1 ? 'commit' : 'commits'}</span>{/if}</span>
            <span class="cidade-hud-dir">
              <label class="cidade-vidro cidade-busca"><span class="sr-only">Procurar na cidade</span>
                {@html svgIcone('search')}
                <input type="search" bind:value={busca3d} placeholder="Procurar" autocomplete="off" spellcheck="false">
                {#if achados != null}<small aria-live="polite">{achados} {achados === 1 ? 'achado' : 'achados'}</small>{/if}
              </label>
              {#if cidade.ruas.length}<button type="button" class="cidade-vidro cidade-dep-botao" aria-pressed={verDependencias} title="Mostra todas as ligações entre arquivos (quem importa quem). As do prédio escolhido aparecem sempre." onclick={trocarDependencias}>{@html svgIcone('git-branch')}Dependências</button>{/if}
            </span>
          </div>
          {#if atividade}
            <p class="cidade-vidro cidade-atividade tipo-{atividade.tipo}" role="status"><i aria-hidden="true"></i>Forja {VERBO[atividade.tipo]} <code>{atividade.caminho}</code>{#if !atividade.existe}<small>(fora da cidade: clique em Atualizar)</small>{/if}</p>
          {/if}
          <div class="cidade-vidro cidade-legenda-3d" aria-hidden="true">
            <span class="cidade-leg-item"><i class="cidade-leg-predio"></i>Altura = tamanho</span>
            <span class="cidade-leg-item cidade-escala"><i></i>nunca mudou → mais alterado</span>
            <span class="cidade-leg-item"><i class="cidade-leg-farol"></i>Farol = muito alterado</span>
          </div>
        {/if}
        {#if aviso3d}
          <div class="cidade-vidro cidade-aviso3d" class:grave={aviso3d.grave} role="status">
            <span>{aviso3d.texto}</span>
            {#if aviso3d.grave}<button type="button" class="btn small primary" onclick={() => trocarModo('lista')}>Ver como lista</button>
            {:else}<button type="button" class="cidade-cartao-fechar" aria-label="Fechar aviso" onclick={() => { aviso3d = null; }}>{@html svgIcone('x')}</button>{/if}
          </div>
        {/if}
        {#if escolhido}
          <article class="cidade-vidro cidade-cartao" aria-label="Arquivo escolhido">
            <button type="button" class="cidade-cartao-fechar" aria-label="Fechar" onclick={fecharCartao}>{@html svgIcone('x')}</button>
            <small class="cidade-cartao-bairro">{bairroDe(escolhido.caminho) || 'raiz do projeto'}</small>
            <h3>{nomeDe(escolhido.caminho)}</h3>
            <dl>
              <div><dt>Tamanho</dt><dd>{tamanhoTexto(escolhido)}</dd></div>
              {#if cidade.git.ativo}
                <div><dt>Mudanças no git</dt><dd><span class="cidade-calor" style:--calor={calor(escolhido)} aria-hidden="true"></span>{escolhido.mudancas ? `${numero(escolhido.mudancas)} ${escolhido.mudancas === 1 ? 'vez' : 'vezes'}` : 'nunca mudou'}</dd></div>
                {#if escolhido.ultima}<div><dt>Última mudança</dt><dd>{data(escolhido.ultima)}</dd></div>{/if}
              {/if}
            </dl>
            {#if ligacoes && (ligacoes.importa.length || ligacoes.usadoPor.length)}
              <div class="cidade-ligacoes">
                {#if ligacoes.importa.length}<p><b>Importa {ligacoes.importa.length}</b> {ligacoes.importa.slice(0, 4).map(nomeDe).join(', ')}{ligacoes.importa.length > 4 ? '…' : ''}</p>{/if}
                {#if ligacoes.usadoPor.length}<p><b>Usado por {ligacoes.usadoPor.length}</b> {ligacoes.usadoPor.slice(0, 4).map(nomeDe).join(', ')}{ligacoes.usadoPor.length > 4 ? '…' : ''}</p>{/if}
              </div>
            {/if}
            {#if onpedirForja}
              {@const escolhidoAgora = escolhido}
              <div class="cidade-cartao-forja">
                <button type="button" class="btn small primary" title={PEDIDO_PRINCIPAL.texto(escolhidoAgora.caminho)} onclick={() => onpedirForja(PEDIDO_PRINCIPAL.texto(escolhidoAgora.caminho))}>{PEDIDO_PRINCIPAL.rotulo}</button>
                <div class="cidade-cartao-opcoes" role="group" aria-label="Pedidos rápidos para a Forja sobre {nomeDe(escolhidoAgora.caminho)}">
                  {#each pedidosDoArquivo(farois.has(escolhidoAgora.caminho)) as p (p.id)}
                    <button type="button" class="cidade-opcao" class:destaque={p.id === 'dividir'} title={p.texto(escolhidoAgora.caminho)} onclick={() => onpedirForja(p.texto(escolhidoAgora.caminho))}>{p.rotulo}</button>
                  {/each}
                </div>
                <small>Abre a conversa com o pedido escrito. Você confere e envia.</small>
              </div>
            {/if}
          </article>
        {/if}
      </div>
      <div class="cidade-rodape">
        <p class="cidade-ajuda">Arraste para girar. Use a roda do mouse (ou dois dedos) para aproximar e o botão direito para mover. Clique num prédio para ver o arquivo.</p>
        <button type="button" class="btn small ghost" title="Copia placa de vídeo, formatos aceitos, extras ligados ou não, resultado da checagem e erros (nada pessoal), para colar no chat" onclick={copiarDiagnostico}>{copiado ? 'Diagnóstico copiado' : 'Copiar diagnóstico'}</button>
      </div>
    {:else}
    <div class="cidade-controles">
      <label class="cidade-filtro"><span>Procurar arquivo</span><input type="search" bind:value={filtro} placeholder="ex.: server.ts" autocomplete="off" spellcheck="false"></label>
      <label class="cidade-ordem"><span>Ordenar por</span>
        <select bind:value={ordem}>
          <option value="mudancas">Mais alterados</option>
          <option value="tamanho">Maiores</option>
          <option value="nome">Nome</option>
        </select>
      </label>
    </div>

    {#if !mostrados}<p class="cidade-info">{filtro ? 'Nenhum arquivo com esse nome.' : 'A pasta não tem arquivos para mostrar.'}</p>{/if}
    <div class="cidade-lista">
      {#each bairros as b (b.nome)}
        <section class="cidade-bairro" aria-label="Bairro {b.nome || 'raiz do projeto'}">
          <h3><span class="cidade-bairro-nome">{b.nome ? `${b.nome}/` : 'Raiz do projeto'}</span>
            <small>{numero(b.arquivos.length)} {b.arquivos.length === 1 ? 'arquivo' : 'arquivos'} · {numero(b.linhas)} {b.linhas === 1 ? 'linha' : 'linhas'}{#if cidade.git.ativo}{' · '}{numero(b.mudancas)} {b.mudancas === 1 ? 'mudança' : 'mudanças'}{/if}</small></h3>
          <table>
            <thead><tr><th scope="col">Arquivo</th><th scope="col">Tamanho</th>{#if cidade.git.ativo}<th scope="col">Mudanças no git</th><th scope="col">Última mudança</th>{/if}</tr></thead>
            <tbody>
              {#each b.arquivos as a (a.caminho)}
                <tr>
                  <th scope="row"><span class="cidade-calor" style:--calor={calor(a)} aria-hidden="true"></span><span class="cidade-arquivo" title={a.caminho}>{nomeDe(a.caminho)}</span></th>
                  <td>{tamanhoTexto(a)}</td>
                  {#if cidade.git.ativo}<td>{a.mudancas ? `${numero(a.mudancas)} ${a.mudancas === 1 ? 'vez' : 'vezes'}` : 'nunca'}</td><td>{data(a.ultima)}</td>{/if}
                </tr>
              {/each}
            </tbody>
          </table>
        </section>
      {/each}
    </div>
    {/if}
  {/if}
</section>

{#if dica && !escolhido}
  <div class="cidade-dica" style:left="{dica.x + 14}px" style:top="{dica.y + 14}px" aria-hidden="true">
    <b>{nomeDe(dica.p.caminho)}</b><small>{bairroDe(dica.p.caminho) || 'raiz do projeto'}</small>
    <span>{tamanhoTexto(dica.p)}{#if cidade?.git.ativo}{' · '}{dica.p.mudancas ? `${numero(dica.p.mudancas)} ${dica.p.mudancas === 1 ? 'mudança' : 'mudanças'}` : 'nunca mudou'}{/if}</span>
  </div>
{/if}
