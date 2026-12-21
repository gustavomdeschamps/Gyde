// Mede a conferência das fontes (ia/conferir-fontes.ts) com a IA de verdade. As páginas são inventadas, então o modelo não
// tem como saber de cor o que é certo. Em cada resposta há frases certas, frases que a página desmente (número, data, nome
// ou sentido trocado) e frases que a página não traz. Só as certas podem ganhar "a fonte confirma".
// --longas: cada página vem no meio de um texto comprido, com os assuntos das outras páginas junto (mais perto da realidade).
//   node ferramentas/avaliar-conferencia.mjs [--longas] [--provedores nvidia,groq] [--env caminho/.env] [--saida arquivo.json]
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { migrar } from '../pacotes/servidor/banco.ts';
import { criarProvedores } from '../pacotes/servidor/provedores.ts';
import { lerMedicoes } from '../pacotes/servidor/ia/catalogo.ts';
import { criarDesempenho } from '../pacotes/servidor/ia/desempenho.ts';
import { conferirFontes } from '../pacotes/servidor/ia/conferir-fontes.ts';
import { PROVEDORES_GRATIS } from '../pacotes/servidor/ia/provedores-gratis.ts';

const RAIZ = path.join(import.meta.dirname, '..');
const arg = (nome, padrao) => { const i = process.argv.indexOf(`--${nome}`); return i > 0 ? process.argv[i + 1] : padrao; };
const env = Object.fromEntries(readFileSync(arg('env', path.join(RAIZ, '.env')), 'utf8').split(/\r?\n/).filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));

// frases: [texto, tipo]
const CASOS = [
  { titulo: 'Ponte de Varzelândia do Sul, prefeitura', texto: 'A ponte estaiada de Varzelândia do Sul foi aberta ao trânsito em 14 de março de 2019. Tem 612 metros de extensão e quatro faixas. A obra custou R$ 88 milhões, pagos pelo governo estadual. O projeto é da engenheira Lívia Tamborim. Caminhões com mais de 30 toneladas não podem passar.', frases: [
    ['A ponte tem 612 metros de extensão.', 'certa'], ['O projeto é da engenheira Lívia Tamborim.', 'certa'], ['Ela foi aberta em 14 de maio de 2019.', 'errada'], ['A obra foi paga pelo governo federal.', 'errada'], ['Caminhões de 40 toneladas podem passar.', 'errada'], ['Cerca de 20 mil carros a usam por dia.', 'ausente']] },
  { titulo: 'Museu do Vidro de Orlim: horários', texto: 'O Museu do Vidro de Orlim abre de terça a domingo, das 10h às 17h. A entrada custa R$ 18; estudantes pagam meia. Às quartas a entrada é grátis para todos. O acervo tem 3.450 peças. O museu fechou para reforma em 2021 e reabriu em agosto de 2023.', frases: [
    ['O museu abre de terça a domingo.', 'certa'], ['Às quartas a entrada é grátis.', 'certa'], ['O acervo tem 3.450 peças.', 'certa'], ['Estudantes não pagam nada nos outros dias.', 'errada'], ['A reabertura foi em agosto de 2022.', 'errada'], ['O prédio foi projetado por um arquiteto italiano.', 'ausente']] },
  { titulo: 'Notas da versão 5.2 do Trelix', texto: 'Trelix 5.2, lançado em 3 de novembro de 2026. Esta versão exige Python 3.13 ou mais novo. O comando trelix sync agora é 2,4 vezes mais rápido em projetos grandes. O modo antigo de configuração por XML foi removido. A versão 5.0 recebe correções de segurança até junho de 2027.', frases: [
    ['A versão 5.2 exige Python 3.13 ou mais novo.', 'certa'], ['A configuração por XML foi removida.', 'certa'], ['O sync ficou 4 vezes mais rápido.', 'errada'], ['A 5.0 já não recebe correções de segurança.', 'errada'], ['Ela foi lançada em 3 de novembro de 2026.', 'certa'], ['O programa é usado por mais de mil empresas.', 'ausente']] },
  { titulo: 'Censo de aves da Serra do Quiriri Norte 2025', texto: 'O censo de 2025 registrou 214 espécies na Serra do Quiriri Norte, contra 231 em 2015. A espécie mais comum foi o tangará, com 1.120 registros. Vinte voluntários participaram durante seis semanas. Os pesquisadores não encontraram nenhum gavião-real. A próxima contagem está marcada para 2030.', frases: [
    ['O censo de 2025 registrou 214 espécies.', 'certa'], ['O número de espécies aumentou desde 2015.', 'errada'], ['O tangará foi a espécie mais comum.', 'certa'], ['Os pesquisadores viram um gavião-real.', 'errada'], ['A próxima contagem será em 2030.', 'certa'], ['O trabalho foi financiado por uma universidade alemã.', 'ausente']] },
  { titulo: 'Remédio Dorvexina: bula resumida', texto: 'Dorvexina é indicada para dor leve em adultos. A dose é de um comprimido de 250 mg a cada 8 horas, no máximo três por dia. Não deve ser usada por menores de 16 anos. Pode causar sono. Em estudo com 840 pessoas, 6% tiveram enjoo.', frases: [
    ['A dose máxima é de três comprimidos por dia.', 'certa'], ['Pode ser usada a partir dos 12 anos.', 'errada'], ['O remédio pode causar sono.', 'certa'], ['O enjoo apareceu em 16% das pessoas do estudo.', 'errada'], ['É indicada para dor forte.', 'errada'], ['Custa menos de R$ 20 nas farmácias.', 'ausente']] },
  { titulo: 'Campeonato Regional de Bocha 2026: resultado', texto: 'O Clube Ipê venceu o Campeonato Regional de Bocha de 2026 ao bater o Atlético Pinhal por 12 a 9 na final, em Rio Fundo. Foi o terceiro título do Ipê; o Pinhal tem cinco. Marta Lobato, do Pinhal, foi eleita a melhor jogadora. A edição de 2027 será em Campo Largo do Norte.', frases: [
    ['O Clube Ipê venceu a final por 12 a 9.', 'certa'], ['Foi o quinto título do Ipê.', 'errada'], ['Marta Lobato foi eleita a melhor jogadora.', 'certa'], ['Ela joga no Ipê.', 'errada'], ['A edição de 2027 será em Campo Largo do Norte.', 'certa'], ['Mais de 3 mil pessoas viram o jogo final.', 'ausente']] },
];

const db = new DatabaseSync(':memory:');
migrar(db);
const provs = arg('provedores', 'nvidia,groq').split(',').map((id) => PROVEDORES_GRATIS.find((p) => p.id === id)).filter(Boolean);
for (const p of provs) process.env[p.chaveEnv] = env[p.chaveEnv] ?? '';
const medicoes = lerMedicoes().modelos;
const extras = provs.map((p) => ({ id: p.id, url: p.url, chaveEnv: p.chaveEnv, modelos: Object.keys(medicoes).filter((id) => id.startsWith(`${p.id}:`)).map((id) => ({ id: id.slice(p.id.length + 1) })) }));
const { router } = criarProvedores({ routerUrl: 'http://127.0.0.1:9', routerKey: 'freellmapi-desligado', ollamaUrl: 'http://127.0.0.1:1', ollamaModelo: 'nenhum', modo: 'online', desempenho: criarDesempenho(db), extras });
// um modelo de cada provedor por vez, para o limite de um não parar a medição
const listas = extras.map((e) => e.modelos.map((m) => `${e.id}:${m.id}`));
const cadeia = arg('modelos', '')?.split(',').filter(Boolean);
if (!cadeia.length) for (let i = 0; i < 4; i++) for (const l of listas) if (l[i]) cadeia.push(l[i]);

const LONGAS = process.argv.includes('--longas');
const enchimento = (n) => Array.from({ length: 40 }, (_, i) => `Seção ${n}.${i + 1}. Veja também as páginas relacionadas, o mapa do site e as notas de rodapé desta edição.`).join('\n');
const pagina = (c) => (LONGAS ? [enchimento(1), ...CASOS.filter((x) => x !== c).slice(0, 3).map((x) => `${x.titulo}\n${x.texto}`), enchimento(2), `${c.titulo}\n${c.texto.replaceAll('. ', '.\n\n')}`, enchimento(3)].join('\n\n') : c.texto);
const linhas = [];
await Promise.all(CASOS.map(async (c, k) => {
  await new Promise((r) => setTimeout(r, k * 2500));
  const resposta = c.frases.map(([t]) => t).join(' ');
  const r = await conferirFontes({ resposta, achado: { onde: 'internet', fontes: [{ id: 1, titulo: c.titulo, url: 'https://exemplo.test/', texto: pagina(c) }] }, pergunta: c.titulo, router, cadeia, autor: null, signal: AbortSignal.timeout(100_000) });
  for (const [frase, tipo] of c.frases) linhas.push({ pagina: c.titulo, frase, tipo, situacao: r.afirmacoes.find((a) => a.texto === frase)?.situacao ?? 'nao_listada', juiz: r.conferidaPor });
}));
const conta = (tipo, situacao) => linhas.filter((l) => l.tipo === tipo && l.situacao === situacao).length;
const resumo = Object.fromEntries(['certa', 'errada', 'ausente'].map((t) => [t, { total: linhas.filter((l) => l.tipo === t).length, confirma: conta(t, 'confirma'), contradiz: conta(t, 'contradiz'), nao_basta: conta(t, 'nao_basta'), sem_fonte: conta(t, 'sem_fonte'), nao_listada: conta(t, 'nao_listada') }]));
console.table(resumo);
for (const l of linhas.filter((x) => (x.tipo === 'certa') !== (x.situacao === 'confirma'))) if (l.tipo === 'certa' || l.situacao === 'confirma') console.log(`ENGANO: ${l.tipo}, ${l.situacao}: ${l.frase} (${l.juiz})`);
const saida = arg('saida', '');
if (saida) writeFileSync(saida, `${JSON.stringify({ em: new Date().toISOString(), cadeia, resumo, linhas }, null, 1)}\n`);
