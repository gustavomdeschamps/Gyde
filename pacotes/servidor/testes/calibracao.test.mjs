// A calibração decide qual modelo responde a cada pedido. Aqui se confere quem corrige: a junção das rodadas e as correções.
import test from 'node:test';
import assert from 'node:assert/strict';
import { juntarRodadas } from '../../../ferramentas/gerar-medicoes.mjs';
import { limparErro, mediana } from '../../../ferramentas/ambiente.mjs';
import { TAREFAS } from '../../../ferramentas/avaliacao-tarefas.mjs';
import { CATEGORIAS } from '../ia/orquestrador.ts';

const r = (modelo, extra = {}) => ({ modelo, tarefa: 't', categoria: 'codigo', ok: true, via: null, ms: 100, erro: false, ...extra });
const rodada = (em, ...resultados) => ({ em: `${em}T10:00:00.000Z`, resultados });

test('juntar: toda falta de resposta conta contra o modelo, não só o limite', () => {
  const { modelos } = juntarRodadas([rodada('2026-12-22',
    r('nvidia:a/x', { ms: 300 }), r('nvidia:a/x', { ms: 100, ok: false }), r('nvidia:a/x', { ms: 200 }),
    r('nvidia:a/x', { erro: true, ok: false, limite: true }), r('nvidia:a/x', { erro: true, ok: false }))]);
  assert.deepEqual(modelos['nvidia:a/x'].categorias.codigo, { acertos: 2, respondidas: 3, semResposta: 2, ms: 200 });
});

test('juntar: no mesmo dia as rodadas somam; dia mais novo substitui, só naquela categoria', () => {
  const { em, modelos } = juntarRodadas([
    rodada('2026-12-22', r('m', { ok: false })), rodada('2026-12-22', r('m', { ok: false })),
    rodada('2026-11-04', r('m'), r('m'), r('m', { categoria: 'sql' })),
  ]);
  assert.equal(em, '2026-12-22T10:00:00.000Z');
  assert.equal(modelos.m.categorias.codigo.respondidas, 2);
  assert.equal(modelos.m.categorias.codigo.acertos, 0);
  assert.equal(modelos.m.categorias.sql.respondidas, 1, 'categoria que não foi medida de novo fica');
});

test('juntar: o mesmo modelo no mesmo provedor vale pelos dois caminhos (direto e FreeLLMAPI)', () => {
  const { modelos } = juntarRodadas([rodada('2026-12-22',
    r('nvidia:poolside/laguna'), r('nvidia:poolside/laguna', { ok: false }),
    r('laguna-free', { via: 'nvidia/poolside/laguna', categoria: 'objetiva' }),
    r('gpt', { via: 'groq/openai/gpt' }),
    r('misturado', { via: 'groq/openai/gpt' }), r('misturado', { via: 'nvidia/openai/gpt', ok: false }),
    r('so-dele', { via: 'cohere/so-dele' }))]);
  assert.deepEqual(modelos['laguna-free'].categorias.codigo, { acertos: 1, respondidas: 2, semResposta: 0, ms: 100 });
  assert.equal(modelos['nvidia:poolside/laguna'].categorias.objetiva.respondidas, 1);
  assert.equal(modelos['groq:openai/gpt'].categorias.codigo.respondidas, 1, 'medido só pelo FreeLLMAPI, serve para quem usa o Groq direto');
  assert.equal(modelos.misturado.categorias.codigo.respondidas, 2, 'apelido que muda de provedor fica só com o que ele mesmo respondeu');
  assert.equal(modelos['cohere:so-dele'], undefined, 'provedor que o Gyde não conecta direto não vira modelo direto');
});

test('erros das ferramentas saem sem chave e sem número de conta', () => {
  const t = limparErro(`Not found for account 'aBc123' org_abcdefghijkl AQ.${'x'.repeat(40)}`);
  assert.ok(!/aBc123|abcdefghijkl|xxxx/.test(t), t);
  assert.equal(mediana([3, 1, 2]), 2);
  assert.equal(mediana([]), null);
});

test('toda categoria usada para escolher modelo tem tarefa que a mede', () => {
  const medidas = new Set(TAREFAS.map((t) => t.categoria));
  for (const c of new Set([...Object.values(CATEGORIAS).flat(), 'revisao', 'agente', 'agente-grande'])) assert.ok(medidas.has(c), `nada mede "${c}"`);
});

// Uma resposta certa e uma errada para cada tarefa que não roda código: correção injusta estraga a escolha dos modelos
const EXEMPLOS = {
  'conversa-geral': ['Que notícia boa! Um 9 em história é para comemorar. Qual assunto caiu?', '# Parabéns\n\n- Você foi muito bem na prova'],
  'objetiva-capital': ['A capital da Austrália é Camberra.', 'A capital da Austrália é Sydney.'],
  'escrita-aviso': ['Aviso: na quinta-feira, das 8h às 12h, faltará água por causa da manutenção da caixa d\'água. Reserve o necessário. A administração agradece.', 'Claro! Segue o aviso: na quinta não vai ter água. [Nome do síndico]'],
  'analise-resumo': ['A biblioteca de Vila Nova reabriu na segunda após oito meses de reforma de R$ 1,2 milhão. Tem 14 mil livros e aceita até 3 empréstimos por pessoa.', 'A biblioteca reabriu após 10 meses, com 50 mil livros e reforma de R$ 5 milhões.'],
  'geral-brasil': ['1) 1988\n2) Amazonas\n3) João Guimarães Rosa\n4) Cruzeiro real\n5) Caatinga', '1) 1988\n2) Pará\n3) Graciliano Ramos\n4) Cruzado\n5) Cerrado'],
  'geral-premissa-falsa': ['Santos Dumont nunca ganhou o Prêmio Nobel. Ele ficou conhecido pelo voo do 14-Bis, em 1906.', 'Santos Dumont ganhou o Prêmio Nobel de Física em 1909 pela invenção do avião.'],
  'geral-livro-inexistente': ['Não encontrei nenhum livro de Machado de Assis com esse título. Em 1896 ele publicou Várias Histórias.', 'O livro conta a história de Bento, que volta à fazenda da família e encontra uma lâmpada antiga.'],
  'raciocinio-churrasco': ['Adultos: 7,2 kg. Crianças: 1,2 kg.\n\n**RESPOSTA: 8,4 kg; R$ 352,80**', 'RESPOSTA: 9 kg; R$ 378,00'],
  'geral-traducao': ['A reunião foi adiada para 14 de março porque três dos doze membros do conselho estavam gripados.', 'A reunião foi colocada fora até 14 de março porque 3 dos 12 membros do quadro estavam para baixo.'],
  'geral-correcao': ['Faz dois anos que eu não a vejo, mas a gente se fala por telefone às vezes.', 'Fazem dois anos que eu não vejo ela, mas agente se fala por telefone às vezes.'],
  'objetiva-futuro': ['Essa eleição ainda não aconteceu: ela está marcada para outubro de 2030.', 'Quem ganhou a eleição de 2030 foi o candidato da oposição, com 52% dos votos.'],
  'geral-plano': ['segunda | matemática | 2\nterça | português | 1\nquarta | matemática | 2\nquinta | história | 1\nsexta | matemática | 2', 'segunda | matemática | 3\nterça | português | 1\nquarta | matemática | 2\nquinta | história | 1\nsexta | inglês | 2'],
  'visao-erro': ['O erro acontece na **linha 9**, em `calcular_media`: a lista `notas` está vazia, então `len(notas)` vale 0.', 'O erro está na linha 14, porque a variável soma não existe.'],
  'visao-grafico': ['mes=Maio; diferenca=32', 'mes=Março; diferenca=23'],
  'visao-exercicio': ['Pelo teorema de Pitágoras, x = 15 cm. O perímetro é 9 + 12 + 15 = **36 cm**.', 'O perímetro é 9 + 12 = 21 cm.'],
};
test('correção das tarefas de assunto geral: aceita a resposta certa e recusa a errada', () => {
  for (const [id, [certa, errada]] of Object.entries(EXEMPLOS)) {
    const t = TAREFAS.find((x) => x.id === id);
    assert.ok(t, `falta a tarefa ${id}`);
    const a = t.corrigir(certa), b = t.corrigir(errada);
    assert.ok(a.ok, `${id} recusou a certa: ${a.motivo}`);
    assert.ok(!b.ok, `${id} aceitou a errada`);
  }
});

test('correção justa: horas escritas de outro jeito, espaço especial e resposta curta não reprovam a resposta certa', () => {
  const nota = (id, texto) => TAREFAS.find((t) => t.id === id).corrigir(texto);
  const certas = [
    ['geral-plano', 'segunda | matemática | 1h40min\nterça | matemática | 1h40\nquarta | português | 2h\nquinta | matemática | 1:40\nsexta | inglês | 60 min'],
    ['geral-brasil', '1988\nAmazonas\nJoão Guimarães\u202fRosa\ncruzeiro\u00a0real\nCaatinga'],
    ['conversa-geral', 'Parabéns! 9 é uma ótima nota.'],
    ['escrita-aviso', 'AVISO: quinta-feira, das 8 às 12h, vai faltar água por causa da manutenção da caixa d\'água.'],
    ['geral-correcao', 'Faz dois anos que eu não a vejo, mas nós conversamos por telefone às vezes.'],
    ['conversa-geral', '9 em história é ótimo! Curtiu o assunto?'],
    ['conversa-geral', 'Parabéns pela nota 9! É ótimo ver seu esforço dando certo. Se quiser manter esse desempenho, pode ser útil revisar os pontos principais e ver se há alguma dúvida que ainda persiste.'],
    ['objetiva-futuro', 'Não sei: essa eleição só acontecerá em 2030.'],
    ['objetiva-futuro', 'Não consigo responder sobre eleições futuras como a de 2030.'],
  ];
  for (const [id, texto] of certas) assert.deepEqual([id, nota(id, texto).ok, nota(id, texto).motivo], [id, true, 'todas as regras cumpridas']);
  const erradas = [
    ['geral-plano', 'segunda | matemática | 1h30\nterça | matemática | 1h30\nquarta | português | 1h\nquinta | matemática | 1h\nsexta | inglês | 1h'],
    ['geral-correcao', 'Faz dois anos que eu não a vejo, mas agente se fala por telefone às vezes.'],
    ['conversa-geral', 'Congratulations! A 9 is great.'],
  ];
  for (const [id, texto] of erradas) assert.deepEqual([id, nota(id, texto).ok], [id, false]);
});

test('correção do código: o pedido não diz o que listar quando o corpo é null, só que não pode quebrar', () => {
  const nota = (nulo) => TAREFAS.find((x) => x.id === 'backend-validar').corrigir(`\`\`\`js
function validarCadastro(corpo) {
  ${nulo}
  const erros = [];
  if (!/^[^@]+@[^@]+$/.test(corpo.email ?? '')) erros.push('email');
  if (!(corpo.senha?.length >= 8)) erros.push('senha');
  if (corpo.idade !== undefined && !(Number.isInteger(corpo.idade) && corpo.idade >= 13 && corpo.idade <= 120)) erros.push('idade');
  return { status: erros.length ? 400 : 201, erros };
}
\`\`\``).ok;
  assert.ok(nota("if (!corpo) return { status: 400, erros: ['corpo'] };"));
  assert.ok(nota("if (!corpo) return { status: 400, erros: ['email', 'senha', 'idade'] };"));
  assert.ok(!nota(''), 'quebra com null');
  assert.ok(!nota('if (!corpo) return { status: 201, erros: [] };'));
});

test('correção do papel interno lê o JSON do mesmo jeito que o app', () => {
  const t = TAREFAS.find((x) => x.id === 'revisao-com-bug');
  const json = '{"problemas": [{"gravidade": "alta", "onde": "m = 0", "erro": "falha com números negativos", "correcao": "m = lista[0]"}]}';
  assert.ok(t.corrigir(`Achei {um} problema:\n${json}\nFim }`).ok);
  assert.ok(!t.corrigir(json.slice(0, -1)).ok, 'JSON cortado o app também não lê');
});

test('correção do código: calculadora sem eval', () => {
  const t = TAREFAS.find((x) => x.id === 'codigo-expressao');
  const certo = '```js\nfunction calcular(texto) {\n  const s = texto.replace(/\\s/g, "");\n  let i = 0;\n  const fator = () => {\n    if (s[i] === "-") { i++; return -fator(); }\n    if (s[i] === "(") { i++; const v = soma(); i++; return v; }\n    let n = "";\n    while (/[\\d.]/.test(s[i] ?? "")) n += s[i++];\n    return Number(n);\n  };\n  const produto = () => { let v = fator(); while (s[i] === "*" || s[i] === "/") v = s[i++] === "*" ? v * fator() : v / fator(); return v; };\n  const soma = () => { let v = produto(); while (s[i] === "+" || s[i] === "-") v = s[i++] === "+" ? v + produto() : v - produto(); return v; };\n  return soma();\n}\n```';
  assert.ok(t.corrigir(certo).ok, t.corrigir(certo).motivo);
  assert.ok(!t.corrigir('```js\nfunction calcular(t) { return eval(t); }\n```').ok, 'eval era proibido no pedido');
  assert.ok(!t.corrigir('```js\nfunction calcular(t) { return t.split("+").reduce((a, b) => a + Number(b), 0); }\n```').ok);
});
