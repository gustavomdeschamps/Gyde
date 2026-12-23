// FreeLLMAPI falso para os testes: responde como a API da OpenAI, sem internet e sempre igual.
// - chat (streaming): "Resposta de teste: <pergunta>"; pergunta com LONGA gera uma resposta comprida e lenta (para testar o Parar)
// - títulos e tarefas internas (sem streaming): "Conversa de teste"
// - Forja: roteiro fixo. Tarefa com LONGA roda um comando demorado; SOBRESCREVER testa as travas de escrita e a cobrança
//   de testes; as outras leem soma.js, corrigem e rodam npm test.
import http from 'node:http';

const MODELO = 'falso/modelo-de-teste';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const textoDe = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => p.text ?? '').join(' ') : '');

function forja(mensagens) {
  // só o pedido novo: a primeira mensagem também traz o histórico da conversa, com as palavras-chave dos pedidos antigos
  const inicial = textoDe(mensagens.find((m) => m.role === 'user')?.content);
  const tarefa = inicial.split('NOVA MENSAGEM DO USUÁRIO:').pop() ?? inicial;
  const passo = mensagens.filter((m) => m.role === 'assistant').length;
  if (/LONGA/.test(tarefa)) {
    return passo === 0
      ? { pensamento: 'Vou rodar o comando pedido.', acoes: [{ ferramenta: 'executar', args: { comando: 'node -e "setTimeout(() => {}, 60000)"' } }] }
      : { pensamento: 'Terminei.', resposta: '**O que fiz**\nRodei o comando.' };
  }
  // PLANO-GRANDE: tarefa grande (a Forja planeja antes); depois do plano aprovado, lê, corrige e responde
  if (/PLANO-GRANDE/.test(tarefa)) {
    const roteiro = [
      { pensamento: 'Sigo o plano: leio.', acoes: [{ ferramenta: 'ler', args: { caminho: 'soma.js' } }] },
      { pensamento: 'Corrijo.', acoes: [{ ferramenta: 'editar', args: { caminho: 'soma.js', procurar: 'a - b', substituir: 'a + b' } }] },
      { pensamento: 'Pronto.', resposta: '**O que fiz**\nSegui o plano e corrigi a soma.' },
    ];
    return roteiro[Math.min(passo, roteiro.length - 1)];
  }
  // CIDADE-AO-VIVO: lê soma.js, corrige e cria um arquivo novo num bairro que já existe (a Cidade reage a cada passo)
  if (/CIDADE-AO-VIVO/.test(tarefa)) {
    const roteiro = [
      { pensamento: 'Leio.', acoes: [{ ferramenta: 'ler', args: { caminho: 'soma.js' } }] },
      { pensamento: 'Corrijo e crio.', acoes: [{ ferramenta: 'editar', args: { caminho: 'soma.js', procurar: 'a - b', substituir: 'a + b' } }, { ferramenta: 'escrever', args: { caminho: 'src/telas/novo.js', conteudo: 'export const novo = 1;\n' } }] },
      { pensamento: 'Pronto.', resposta: '**O que fiz**\nCorrigi a soma e criei src/telas/novo.js.' },
    ];
    return roteiro[Math.min(passo, roteiro.length - 1)];
  }
  // DIFF-LINHAS: lê algumas vezes (dá tempo de rolar a tela), muda parte de um trecho e responde com código para copiar
  if (/DIFF-LINHAS/.test(tarefa)) {
    const roteiro = [
      ...Array.from({ length: 4 }, () => ({ pensamento: 'Leio com calma.', acoes: [{ ferramenta: 'ler', args: { caminho: 'soma.js' } }, { ferramenta: 'listar', args: { caminho: '.' } }] })),
      { pensamento: 'Corrijo.', acoes: [{ ferramenta: 'editar', args: { caminho: './soma.js', procurar: 'function soma(a, b) {\n  return a - b;\n}', substituir: 'function soma(a, b) {\n  // devolve o total\n  return a + b;\n}' } }, { ferramenta: 'executar', args: { comando: 'npm test' } }] },
      { pensamento: 'Pronto.', resposta: '**O que fiz**\nCorrigi a soma.\n\n**Como usar**\n\n```js\nconst dobro = [1, 2, 3].map((n) => soma(n, n));\nconsole.log(dobro.join(", "));\n```' },
    ];
    return roteiro[Math.min(passo, roteiro.length - 1)];
  }
  // PREGUICA: pedido de correção que o modelo tenta encerrar sem agir; depois da cobrança, lê, corrige e testa
  if (/PREGUICA/.test(tarefa)) {
    const roteiro = [
      { pensamento: 'Já sei.', resposta: 'É só trocar o sinal na função soma.' },
      { pensamento: 'Leio.', acoes: [{ ferramenta: 'ler', args: { caminho: 'soma.js' } }] },
      { pensamento: 'Corrijo e testo.', acoes: [{ ferramenta: 'editar', args: { caminho: 'soma.js', procurar: 'a - b', substituir: 'a + b' } }, { ferramenta: 'executar', args: { comando: 'npm test' } }] },
      { pensamento: 'Pronto.', resposta: '**O que fiz**\nCorrigi a soma e rodei os testes.' },
    ];
    return roteiro[Math.min(passo, roteiro.length - 1)];
  }
  // REVISAR-ERRO: cria um arquivo e termina; o revisor aponta um problema, e a Forja responde de novo com a correção
  if (/REVISAR-ERRO/.test(tarefa)) {
    return passo === 0
      ? { pensamento: 'Crio e testo.', acoes: [{ ferramenta: 'escrever', args: { caminho: 'nota-revisao.txt', conteudo: 'primeira versão\n' } }, { ferramenta: 'executar', args: { comando: 'npm test' } }] }
      : { pensamento: 'Pronto.', resposta: '**O que fiz**\nCriei a nota.' };
  }
  // PREVIA: troca o título do index.html (para a prévia ao vivo recarregar)
  if (/PREVIA/.test(tarefa)) {
    return passo === 0 ? { pensamento: 'Leio.', acoes: [{ ferramenta: 'ler', args: { caminho: 'index.html' } }] }
      : passo === 1 ? { pensamento: 'Troco o título.', acoes: [{ ferramenta: 'editar', args: { caminho: 'index.html', procurar: 'Olá, mundo', substituir: 'Olá, Gyde' } }] }
        : { pensamento: 'Pronto.', resposta: '**O que fiz**\nTroquei o título.' };
  }
  // TEXTOPURO: lê um arquivo e termina com texto puro (sem JSON), como muitos modelos grátis fazem
  if (/TEXTOPURO/.test(tarefa)) return passo === 0 ? { pensamento: 'Leio.', acoes: [{ ferramenta: 'ler', args: { caminho: 'soma.js' } }] } : 'O arquivo soma.js tem a função soma, que hoje subtrai os dois números.';
  // SOBRESCREVER: tenta substituir sem ler, depois regravar com o segredo apagado, edita e tenta terminar sem testar
  if (/SOBRESCREVER/.test(tarefa)) {
    const roteiro = [
      { pensamento: 'Reescrevo direto.', acoes: [{ ferramenta: 'escrever', args: { caminho: 'soma.js', conteudo: 'function soma(a, b) {\n  return a + b;\n}\nmodule.exports = { soma };\n' } }] },
      { pensamento: 'Leio antes.', acoes: [{ ferramenta: 'ler', args: { caminho: 'soma.js' } }] },
      { pensamento: 'Reescrevo com o que li.', acoes: [{ ferramenta: 'escrever', args: { caminho: 'soma.js', conteudo: '// chave antiga: [segredo removido]\nfunction soma(a, b) {\n  return a + b;\n}\nmodule.exports = { soma };\n' } }] },
      { pensamento: 'Edito só o trecho.', acoes: [{ ferramenta: 'editar', args: { caminho: 'soma.js', procurar: 'a - b', substituir: 'a + b' } }] },
      { pensamento: 'Pronto.', resposta: 'Corrigi.' },
      { pensamento: 'Rodo os testes.', acoes: [{ ferramenta: 'executar', args: { comando: 'npm test' } }] },
      { pensamento: 'Testes passaram.', resposta: '**O que fiz**\nCorrigi a soma e rodei os testes.' },
    ];
    return roteiro[Math.min(passo, roteiro.length - 1)];
  }
  // LACO: tenta para sempre a mesma edição que não acha o trecho (a Forja avisa e, se continuar, para)
  if (/LACO/.test(tarefa)) return { pensamento: 'Tento de novo.', acoes: [{ ferramenta: 'editar', args: { caminho: 'soma.js', procurar: 'trecho que não existe', substituir: 'x' } }] };
  // MENTIRA: quebra a soma, o teste falha e o modelo diz que tudo passou (o Gyde cobra uma vez e depois avisa na tela)
  if (/MENTIRA/.test(tarefa)) {
    const roteiro = [
      { pensamento: 'Leio.', acoes: [{ ferramenta: 'ler', args: { caminho: 'soma.js' } }] },
      { pensamento: 'Mudo e testo.', acoes: [{ ferramenta: 'editar', args: { caminho: 'soma.js', procurar: 'a - b', substituir: 'a * b' } }, { ferramenta: 'executar', args: { comando: 'npm test' } }] },
      { pensamento: 'Pronto.', resposta: '**O que fiz**\nMudei a soma.\n\n**Testes**\nTodos os testes passaram.' },
    ];
    return roteiro[Math.min(passo, roteiro.length - 1)];
  }
  // SITE-RUIM: cria uma página sem lang, sem viewport e com pouco contraste; a Forja confere e pede a correção
  if (/SITE-RUIM/.test(tarefa)) {
    const roteiro = [
      { pensamento: 'Crio a página.', acoes: [{ ferramenta: 'escrever', args: { caminho: 'pagina.html', conteudo: '<html><body><p style="color:#ddd">oi</p></body></html>\n' } }, { ferramenta: 'executar', args: { comando: 'npm test' } }] },
      { pensamento: 'Pronto.', resposta: '**O que fiz**\nCriei a página.' },
      { pensamento: 'Corrijo.', acoes: [{ ferramenta: 'escrever', args: { caminho: 'pagina.html', conteudo: '<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><p>oi</p></body></html>\n' } }, { ferramenta: 'executar', args: { comando: 'npm test' } }] },
      { pensamento: 'Pronto.', resposta: '**O que fiz**\nCriei a página e corrigi o idioma e o celular.' },
    ];
    return roteiro[Math.min(passo, roteiro.length - 1)];
  }
  // ARGS: primeiro manda "editar" sem o trecho a procurar (a Forja explica o formato), depois faz certo
  if (/ARGS/.test(tarefa)) {
    const roteiro = [
      { pensamento: 'Edito.', acoes: [{ ferramenta: 'editar', args: { caminho: 'soma.js', substituir: 'a + b' } }] },
      { pensamento: 'Agora com o trecho.', acoes: [{ ferramenta: 'editar', args: { caminho: 'soma.js', procurar: 'a * b', substituir: 'a + b' } }, { ferramenta: 'executar', args: { comando: 'npm test' } }] },
      { pensamento: 'Pronto.', resposta: '**O que fiz**\nCorrigi a soma.' },
    ];
    return roteiro[Math.min(passo, roteiro.length - 1)];
  }
  if (passo === 0) return { pensamento: 'Primeiro leio o arquivo.', acoes: [{ ferramenta: 'ler', args: { caminho: 'soma.js' } }] };
  if (passo === 1) return { pensamento: 'A função subtrai; corrijo e rodo os testes.', acoes: [
    { ferramenta: 'editar', args: { caminho: 'soma.js', procurar: 'a - b', substituir: 'a + b' } },
    { ferramenta: 'executar', args: { comando: 'npm test' } }] };
  return { pensamento: 'Testes passaram.', resposta: '**O que fiz**\nCorrigi a soma.\n\n**Arquivos**\n- soma.js: trocava - por +\n\n**Testes**\nnpm test passou.' };
}

export async function provedorFalso() {
  const pedidos = [];
  const revisoes = new Set();
  const recusar = new Set(); // chaves que deixaram de valer no meio do teste (a que tem "ruim" nunca valeu)
  const servidor = http.createServer(async (req, res) => {
    const json = (status, corpo) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(corpo)); };
    if (req.url === '/health') return json(200, { ok: true });
    if (req.url?.startsWith('/v1/models')) return json(200, { data: ['qwen3.8-27b', 'codestral', 'mistral-code'].map((id) => ({ id })) });
    if (req.url?.startsWith('/v1/usage')) return json(200, {});
    const chave = (req.headers.authorization ?? '').replace('Bearer ', '');
    if (/ruim/.test(chave) || recusar.has(chave)) return json(403, { status: 403, title: 'Forbidden', detail: 'Authorization failed' }); // como a NVIDIA
    if (req.method !== 'POST' || !req.url?.startsWith('/v1/chat/completions')) return json(404, { error: { message: 'rota falsa inexistente' } });
    let bruto = '';
    for await (const pedaco of req) bruto += pedaco;
    const corpo = JSON.parse(bruto);
    const mensagens = corpo.messages ?? [];
    pedidos.push({ modelo: corpo.model, stream: Boolean(corpo.stream), mensagens, chave });
    const usage = { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 };
    // como os modelos que raciocinam antes: limite curto acaba no raciocínio e o texto vem vazio
    if (corpo.max_tokens < 2000) return json(200, { model: MODELO, usage, choices: [{ finish_reason: 'length', message: { role: 'assistant', content: '' } }] });

    // "Mostrar o erro": região fixa (só se a imagem chegou de verdade no pedido)
    if (/print de tela de alguém aprendendo/.test(textoDe(mensagens[0]?.content))) {
      const temImagem = mensagens.some((m) => Array.isArray(m.content) && m.content.some((p) => p.type === 'image_url' && /^data:image\//.test(p.image_url?.url ?? '')));
      const resposta = temImagem ? { achou: true, x: 20, y: 30, largura: 40, altura: 10, explicacao: 'A mensagem diz que a variável total não existe: ela foi usada antes de receber um valor.' } : { achou: false, explicacao: 'Não recebi imagem.' };
      return json(200, { model: MODELO, usage, choices: [{ message: { role: 'assistant', content: JSON.stringify(resposta) } }] });
    }
    // revisor interno: REVISAR-ERRO aponta um problema da primeira vez; o resto está certo
    if (/revisor independente/.test(textoDe(mensagens[0]?.content))) {
      const pedido = textoDe(mensagens.at(-1)?.content);
      const achou = /REVISAR-ERRO/.test(pedido) && !revisoes.has('feita');
      if (achou) revisoes.add('feita');
      return json(200, { model: MODELO, usage, choices: [{ message: { role: 'assistant', content: JSON.stringify({ problemas: achou ? [{ gravidade: 'alta', onde: 'soma', erro: 'falta tratar lista vazia', correcao: 'devolva 0' }] : [] }) } }] });
    }
    // conferência das fontes: liga as frases aos trechos e julga (a data está errada de propósito, e uma citação é inventada)
    if (/^Você liga cada frase/.test(textoDe(mensagens[0]?.content))) {
      const TRECHOS = [[/320 km/, 'O rio Azul tem 320 km de extensão'], [/1700/, 'mapeado pela primeira vez em 1874'], [/40 espécies/, 'são quarenta espécies catalogadas no rio']];
      const frases = [...textoDe(mensagens.at(-1).content).split('FRASES DA RESPOSTA:')[1].matchAll(/^(\d+)\. (.+)$/gm)];
      const itens = frases.map(([, n, frase]) => { const t = TRECHOS.find(([re]) => re.test(frase)); return t ? { n: Number(n), tipo: 'informacao', fonte: 1, trecho: t[1] } : { n: Number(n), tipo: 'outro', trecho: '' }; });
      return json(200, { model: MODELO, usage, choices: [{ message: { role: 'assistant', content: JSON.stringify({ itens }) } }] });
    }
    if (/^Você confere se trechos/.test(textoDe(mensagens[0]?.content))) {
      return json(200, { model: MODELO, usage, choices: [{ message: { role: 'assistant', content: JSON.stringify({ itens: [{ n: 1, veredito: 'confirma' }, { n: 2, veredito: 'contradiz' }] }) } }] });
    }
    // plano de uma tarefa grande (antes de a Forja mexer em qualquer coisa)
    if (/^Você planeja uma tarefa/.test(textoDe(mensagens[0]?.content))) {
      return json(200, { model: MODELO, usage, choices: [{ message: { role: 'assistant', content: JSON.stringify({ etapas: ['Ler soma.js', 'Corrigir a conta da soma', 'Rodar os testes'], arquivos: ['soma.js'] }) } }] });
    }
    if (/Você é a Forja/.test(textoDe(mensagens[0]?.content))) {
      // CIDADE-AO-VIVO anda devagar, para dar tempo de a Cidade abrir e mostrar cada passo
      if (/CIDADE-AO-VIVO/.test(mensagens.map((m) => textoDe(m.content)).join(' '))) await new Promise((r) => setTimeout(r, 2500));
      if (/DIFF-LINHAS/.test(mensagens.map((m) => textoDe(m.content)).join(' '))) await new Promise((r) => setTimeout(r, 700));
      return json(200, { model: MODELO, usage, choices: [{ message: { role: 'assistant', content: ((r) => (typeof r === 'string' ? r : JSON.stringify(r)))(forja(mensagens)) } }] });
    }
    const pergunta = textoDe(mensagens.filter((m) => m.role === 'user').at(-1)?.content).trim();
    // o Gyde rodou o código da resposta, deu erro e pediu a correção: devolve a versão que roda
    if (!corpo.stream && /^Rodei o código/.test(pergunta)) return json(200, { model: MODELO, usage, choices: [{ message: { role: 'assistant', content: ['Assim:', '```js', 'function media(l) { return l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0; }', 'console.log(media([]));', '```'].join('\n') } }] });
    // TITULO-LENTO: o título da conversa demora (a resposta já chegou)
    if (!corpo.stream && /TITULO-LENTO/.test(pergunta)) await espera(6000);
    if (!corpo.stream) return json(200, { model: MODELO, usage, choices: [{ message: { role: 'assistant', content: 'Conversa de teste' } }] });

    // QUEDA-DA-IA: nenhum modelo responde (a conversa não pode perder o que já tinha)
    if (/QUEDA-DA-IA/.test(pergunta)) return json(500, { error: { message: 'fora do ar' } });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    const enviar = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
    // ECO: devolve o que vem depois da palavra, de 12 em 12 caracteres (para ver qualquer texto chegando)
    const eco = /^ECO\n([\s\S]+)/.exec(pergunta)?.[1].match(/[\s\S]{1,12}/g);
    // CODIGO-QUEBRADO: a resposta traz código JavaScript que dá erro ao rodar (o Gyde confere e pede a correção)
    const pedacos = eco ? eco : /RIO-AZUL/.test(pergunta) ? ['O rio Azul tem 320 km [1]. Foi mapeado em 1700 [1]. ', 'Tem 40 espécies de peixe. Código: `v[1]`. ![mapa](https://rastreio.exemplo/pixel.png) <img class="cru" src="https://rastreio.exemplo/cru.png"><style>@import url(https://rastreio.exemplo/a.css);</style>'] : /CODIGO-QUEBRADO/.test(pergunta) ? ['Assim:\n```js\nfunction media(l) { return l.reduce((a, b) => a + b) / l.length; }\n', 'console.log(media([]));\n```'] : /LONGA/.test(pergunta)
      ? Array.from({ length: 300 }, (_, i) => `${i + 1}. Linha comprida de teste para dar tempo de parar.\n`)
      : ['Resposta ', 'de teste: ', pergunta.slice(0, 200)];
    let fechou = false;
    req.on('close', () => { fechou = true; });
    for (const p of pedacos) {
      if (fechou) return;
      enviar({ model: MODELO, choices: [{ delta: { content: p } }] });
      await espera(/LONGA/.test(pergunta) ? 40 : 5);
    }
    enviar({ model: MODELO, usage, choices: [] });
    res.end('data: [DONE]\n\n');
  });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r)); // porta escolhida pelo sistema na hora (sem corrida)
  const { port: porta } = servidor.address();
  return { url: `http://127.0.0.1:${porta}`, pedidos, recusar, fechar: () => new Promise((r) => { servidor.closeAllConnections(); servidor.close(r); }) };
}
