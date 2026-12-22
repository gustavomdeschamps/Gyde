// Conectar IA, do zero: sem nenhuma chave, o aviso leva à tela; chave em formato errado, chave recusada e chave certa dizem
// claramente o que houve; a chave nunca volta para a tela; depois de conectar, o chat responde pela NVIDIA (falsa). Uma
// segunda chave fica de reserva: só entra quando a empresa recusa a primeira.
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { subirServidor, abrirNavegador, clienteApi, placar } from './ajuda.mjs';
import { provedorFalso } from './provedor-falso.mjs';

const { ok, fim } = placar();
const ia = await provedorFalso();
const servidor = await subirServidor({ env: { FREELLMAPI_KEY: '', GYDE_URL_NVIDIA: `${ia.url}/v1`, GYDE_URL_GOOGLE: `${ia.url}/v1`, GYDE_URL_GROQ: `${ia.url}/v1`, GYDE_URL_OPENROUTER: `${ia.url}/v1` } });
const api = clienteApi(servidor.base);
const conta = await api.criarConta({ nome: 'Lia' });
const nav = await abrirNavegador();
const { avaliar, esperar } = nav;
const CHAVE = `nvapi-${'teste0'.repeat(6)}`, RESERVA = `nvapi-${'teste0'.repeat(5)}segunda`;
const cartao = (id) => `[...document.querySelectorAll('.conexao')].find((c) => c.querySelector('h3')?.id === 'conexao-${id}')`;
const colar = (id, valor) => avaliar(`(() => { const c = ${cartao(id)}; const i = c.querySelector('input'); i.value = ${JSON.stringify(valor)}; i.dispatchEvent(new Event('input', { bubbles: true })); c.querySelector('form').requestSubmit(); return 1; })()`);
const resultado = (id) => `(${cartao(id)}?.querySelector('.conexao-resultado')?.textContent || '')`;
try {
  await nav.entrar(servidor.base, conta);
  await nav.ir(`${servidor.base}/?r=1#/`, 2500);
  ok('sem chave nenhuma: o aviso do topo diz que a IA não está conectada', await esperar(`!document.querySelector('#banner').hidden && /IA ainda não está conectada/.test(document.querySelector('#banner').textContent)`));
  await avaliar(`document.querySelector('#bannerConfigIa').click()`);
  ok('o aviso abre Configurações > Conectar IA', await esperar(`document.querySelector('[data-painel="conectar"] .conexao') !== null`, 5000));
  const tela = await avaliar(`(() => { const p = document.querySelector('[data-painel="conectar"]'); return { texto: p.innerText, iniciais: [...p.querySelectorAll('.conectar-grade')][0]?.querySelectorAll('.conexao').length, opcionais: [...p.querySelectorAll('.conectar-grade')][1]?.innerText }; })()`);
  ok('explica o que é uma chave em linguagem simples', /parecido com uma senha/.test(tela.texto));
  ok('"Escolha uma chave para começar" com dois cartões: NVIDIA e Google', /Escolha uma chave para começar/.test(tela.texto) && tela.iniciais === 2 && /NVIDIA/.test(tela.texto) && /Google AI Studio/.test(tela.texto));
  ok('Groq é opcional, e a tela diz que é ele quem pesquisa', /Groq/.test(tela.opcionais) && /serve de reserva e é quem faz a pesquisa na internet\./.test(tela.opcionais) && !/Forja/.test(tela.opcionais));
  ok('OpenRouter é opcional, com o limite grátis e o aviso de privacidade', /OpenRouter/.test(tela.opcionais) && /50 pedidos grátis por dia/.test(tela.opcionais) && /não mande dados pessoais/.test(tela.opcionais));
  ok('aviso de 18 anos', /18 anos ou mais/.test(tela.texto));
  ok('aviso de privacidade do Google', /pessoas podem ler essas conversas/.test(tela.texto));
  ok('aviso de que o teste da NVIDIA pode mudar', /teste grátis da NVIDIA.*pode encerrar/s.test(tela.texto));
  ok('FreeLLMAPI fica em "Avançado"', /Avançado: FreeLLMAPI/.test(tela.texto));
  ok('cada cartão tem link para criar a chave, campo e "Testar chave"', await avaliar(`[...document.querySelectorAll('.conexao')].every((c) => c.querySelector('a[target="_blank"][href^="https://"]') && c.querySelector('input[type="password"]') && /Testar chave/.test(c.querySelector('form button').textContent))`));

  await colar('nvidia', 'minha-chave-123');
  ok('formato errado: diz como a chave começa', await esperar(`/começa com "nvapi-"/.test(${resultado('nvidia')})`, 5000));
  ok('Google: os passos mostram como a chave nova começa (AQ.)', await avaliar(`/começa com AQ\\./.test(${cartao('google')}.textContent)`));
  await colar('google', `AQ.${'teste0'.repeat(8)}`);
  ok('Google: a chave nova (AQ.) é aceita e conecta', await esperar(`/Funcionou! O Gyde já pode usar o Google/.test(${resultado('google')})`, 8000));
  await avaliar(`([...${cartao('google')}.querySelectorAll('button')].find((b) => /Desconectar/.test(b.textContent)).click(), 1)`);
  await esperar(`!/Conectado/.test(${cartao('google')}.textContent)`, 5000);
  await colar('nvidia', `nvapi-${'ruim00'.repeat(6)}`);
  ok('chave recusada pelo provedor: diz que foi recusada e o que fazer', await esperar(`/recusou essa chave.*copiou ela inteira/.test(${resultado('nvidia')})`, 8000));
  await colar('nvidia', CHAVE);
  ok('chave certa: "Funcionou!"', await esperar(`/Funcionou! O Gyde já pode usar a NVIDIA/.test(${resultado('nvidia')})`, 8000));
  ok('o cartão fica "Conectado" e o campo some', await esperar(`/Conectado/.test(${cartao('nvidia')}.textContent) && !${cartao('nvidia')}.querySelector('input')`, 3000));
  ok('a chave não aparece em lugar nenhum da tela', await avaliar(`!document.documentElement.outerHTML.includes(${JSON.stringify(CHAVE)}) && ![...document.querySelectorAll('input')].some((i) => i.value.includes('teste0'))`));
  const respostas = await avaliar(`(async () => { let t = ''; for (const u of ['/api/ia/conexoes', '/api/status', '/api/uso', '/api/settings']) t += await (await fetch(u, { headers: { 'x-gyde': '1' } })).text(); return t; })()`);
  ok('nenhuma resposta da API devolve a chave', !respostas.includes(CHAVE));
  const env = existsSync(path.join(servidor.pasta, '.env')) ? readFileSync(path.join(servidor.pasta, '.env'), 'utf8') : '';
  ok('a chave foi salva no .env deste computador', env.includes(`NVIDIA_API_KEY=${CHAVE}`));
  ok('o aviso do topo some', await esperar(`document.querySelector('#banner').hidden || !/IA ainda não está conectada/.test(document.querySelector('#banner').textContent)`, 5000));
  await avaliar(`([...${cartao('nvidia')}.querySelectorAll('button')].find((b) => /Testar de novo/.test(b.textContent)).click(), 1)`);
  ok('"Testar de novo" usa a chave salva', await esperar(`/Funcionou/.test(${resultado('nvidia')})`, 8000));

  const perguntar = async () => {
    const antes = ia.pedidos.length, conv = await (await api.pedir('POST', '/api/conversations', {})).json();
    const sse = await (await api.pedir('POST', `/api/conversations/${conv.id}/messages`, { mode: 'new', content: 'o que é uma variável?', attachments: [], model: 'gyde-1', kind: 'chat' })).text();
    return { sse, chaves: ia.pedidos.slice(antes).filter((p) => p.stream).map((p) => p.chave) };
  };
  const clicar = (id, texto) => avaliar(`([...${cartao(id)}.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(texto)}).click(), 1)`);
  const uma = await perguntar();
  ok('depois de conectar, o chat responde pela NVIDIA, direto, sem FreeLLMAPI', /"type":"done"/.test(uma.sse) && uma.chaves.includes(CHAVE), uma.sse.slice(0, 200));

  await clicar('nvidia', 'Chave de reserva');
  ok('"Chave de reserva" abre o campo e avisa que ela não aumenta o limite', await esperar(`${cartao('nvidia')}.querySelector('input') && /não aumenta o seu limite grátis/.test(${cartao('nvidia')}.textContent)`, 3000));
  await colar('nvidia', RESERVA);
  ok('a segunda chave é salva como reserva, e o campo some', await esperar(`/São 2 chaves salvas neste computador: uma em uso e 1 de reserva/.test(${cartao('nvidia')}.textContent) && !${cartao('nvidia')}.querySelector('input')`, 8000));
  ok('as duas chaves ficam no .env, numa linha só', readFileSync(path.join(servidor.pasta, '.env'), 'utf8').split('\n').filter((l) => l.startsWith('NVIDIA_API_KEY=')).join() === `NVIDIA_API_KEY=${CHAVE},${RESERVA}`);
  const duas = await perguntar();
  ok('com as duas valendo, só a primeira é usada', duas.chaves.length > 0 && duas.chaves.every((c) => c === CHAVE));
  ia.recusar.add(CHAVE);
  const tres = await perguntar();
  ok('a empresa recusou a primeira: a reserva responde na mesma pergunta', /"type":"done"/.test(tres.sse) && tres.chaves.every((c) => c === RESERVA) && tres.chaves.length > 0, tres.sse.slice(0, 200));
  await clicar('nvidia', 'Testar de novo');
  ok('"Testar de novo" confere as duas e diz quantas funcionam', await esperar(`/1 de 2 chaves funciona/.test(${resultado('nvidia')}) && /uma em uso e 1 recusada/.test(${cartao('nvidia')}.textContent)`, 8000));
  ia.recusar.add(RESERVA);
  const quatro = await perguntar();
  ok('todas recusadas: o chat diz que a chave foi recusada e onde trocar', /A NVIDIA recusou a chave\. Abra Configurações > Conectar IA/.test(quatro.sse), quatro.sse.slice(0, 300));
  await clicar('nvidia', 'Testar de novo');
  ok('a tela mostra "Chave recusada" e já traz o campo para colar outra', await esperar(`/Chave recusada/.test(${cartao('nvidia')}.textContent) && !/Conectado/.test(${cartao('nvidia')}.textContent) && ${cartao('nvidia')}.querySelector('input')`, 8000));
  ok('nenhuma chave aparece na tela', await avaliar(`!document.documentElement.outerHTML.includes(${JSON.stringify(CHAVE)}) && !document.documentElement.outerHTML.includes(${JSON.stringify(RESERVA)})`));
  await avaliar(`document.querySelector('dialog.config').close()`);
  ok('sem erro de JavaScript', nav.erros.length === 0, nav.erros.slice(0, 3).join(' | '));
  ok('sem resposta fora do contrato', !servidor.foraDoContrato(), servidor.foraDoContrato() ?? '');
} finally { await nav.fechar(); await servidor.parar(); await ia.fechar(); }
process.exit(fim());
