// Núcleo da decisão, parte 1: entende o tipo de pedido sem chamar IA nenhuma (rápido, grátis, previsível e testável).
// São regras simples sobre o texto. Errar aqui custa pouco: só muda qual modelo é tentado primeiro e o complemento das instruções.
export type Tarefa = 'conversa' | 'objetiva' | 'raciocinio' | 'codigo' | 'sql' | 'frontend' | 'backend' | 'escrita' | 'analise' | 'etapas' | 'visao' | 'geral';
export const SOFTWARE: ReadonlySet<Tarefa> = new Set<Tarefa>(['codigo', 'sql', 'frontend', 'backend']);
export interface Classificacao { tarefa: Tarefa; complexidade: 1 | 2 | 3; importante: boolean; incerta: boolean; motivos: string[] }

const SQL = /\b(sql|select\s.+\sfrom|join|group by|postgres|mysql|sqlite|consulta (n|a)o banco de dados|tabelas?\b.*\b(banco|colunas?)|chave estrangeira)\b/i;
// Palavras que também existem fora da programação (tela, rota, servidor, função, classe...) só contam com outro sinal junto
const FRONT = /\b(html|css|react|svelte|vue|tailwind|flexbox|div|front-?end|angular ?js|(no|em|com) angular)\b/i;
const FRONT_FRACO = /\b(bot[ãa]o|tela|layout|responsiv\w*|interface)\b/i;
const BACK = /\b(api|endpoint|fastapi|flask|django|spring boot|node\.?js|servidor (web|http|local|node)|back-?end|middleware|jwt|docker|webhook|rota express)\b/i;
const BACK_FRACO = /\b(rota|express|servidor|autentica[çc][ãa]o)\b/i;
// sinais fortes: o pedido é sobre código mesmo. "código", "erro" e "bug" sozinhos não bastam ("código de status", "erro de português")
const CODIGO_FORTE = /```|\b(traceback|stack trace|python|javascript|typescript|java(?! na\b)|c\+\+|c#|php|kotlin|rust|golang|algoritmo|compil\w*|loop|refator\w*|recurs(ão|iva|ivo)|git|npm|pip|\w+Error|\w+Exception)(?![\p{L}\p{N}_])/iu;
const CODIGO_CONTEXTO = new RegExp([
  String.raw`\b(meu|esse|este|seu|nesse|neste|no|o|só o) c[óo]digo(?! (de|do|da|civil|penal|postal|morse|gen[ée]tico|florestal|eleitoral))`,
  String.raw`\berro (de sintaxe|de compila|na linha|ao (rodar|compilar|instalar|importar|executar))|\blinha \d+|\b(tem|achei|deu|corrij\w+|resolv\w+) (um|o|esse|este)? ?bug\b`,
  String.raw`\b(crie|cria|criar|fa[çc]a|faz|fazer|escreva|implemente|desenvolva|desenvolver|montar?) (um|uma|o|a)? ?((fun[çc][ãa]o|programa|script|classe) (que|para|recursiva|em)|(app|aplicativo|site|p[áa]gina web|landing page|bot|jogo (em|para celular|de navegador))(?![\p{L}]))`,
  String.raw`\bclasse (abstrata|pai|filha|base)\b`,
].join('|'), 'iu');
const CODIGO_FRACO = /\b(c[óo]digo|fun[çc][ãa]o|programa|script|vari[áa]ve(l|is)|la[çc]o|classe|erro|bug|exce[çc][ãa]o)(?![\p{L}\p{N}_])/giu;
const PEDE_TEXTO = /\b(escrev[aeo]|redija|crie|fa[çc]a|elabore|reescreva) (um|uma|o|a|meu|minha)? ?(poema|conto|hist[óo]ria|texto|reda[çc][ãa]o|carta|e-?mail|post|artigo|legenda|slogan|mensagem)\b/i;
const ESCRITA = /\b(poema|conto|hist[óo]ria|reda[çc][ãa]o|carta|e-?mail|legenda|slogan|mensagem para|reescreva|resuma em tom)\b/i;
const ANALISE = /\b(analis[ea]|an[áa]lise|compare|interprete|com base (n[oa]|nesse|neste|s[óo])|resum[ae]|logs?\b|o que (esse|este) (documento|texto|log|relat[óo]rio))\b/i;
const RACIOCINIO = /\b(quantos?|quantas?|calcule|prove|demonstre|l[óo]gica|probabilidade|equa[çc][ãa]o|m[úu]ltiplos?|vem antes|qual [ée] a ordem)\b/i;
const CONVERSA = /^(oi|ol[áa]|e a[íi]|opa|bom dia|boa tarde|boa noite|obrigad[oa]|valeu|tudo bem|beleza|tchau|kk+|haha|ok\b|show)/i;
const MATERIAL = /\b(est[ea]s?|ess[ea]s?|n?est[ea]|n?ess[ea]|abaixo|a seguir|anexo|logs?)\b/i;
const PEDE_EXPLICACAO = /^(como (?!se (chama|escreve|diz))|por ?que|quais|o que (diz|[ée] .+ (e|com|segundo))|qual (a|[ée] a) diferen[çc]a|me (explique|explica|fale|ajud)|explique|compare)\b/i; // pergunta que pede mais que uma frase
const PERGUNTA = /\?\s*$|^(o que|qual|quem|quando|onde|como|quanto)\b/i;
const IMPORTANTE = /\b(importante|cr[íi]tico|produ[çc][ãa]o|n[ãa]o pode (falhar|errar|ter erro)|revise com cuidado|com muito cuidado|tenha certeza|prova amanh[ãa]|entrega final|dinheiro|pagamento|seguran[çc]a)\b/i;
const INCERTA = /\b(tem certeza|qual est[áa] certo|n[ãa]o sei qual|depende|vale a pena|melhor op[çc][ãa]o|devo usar|qual escolher|compara[çc][ãa]o)\b/i;
const ETAPAS = /(^|\s)1[.)]\s.+(\s|;)2[.)]\s|(^|\n)\s*primeiro[,:].+\b(depois|segundo)[,:]|\bsiga exatamente\b/is;
const SISTEMA = /\b(sistema|aplica[çc][ãa]o|aplicativo|plataforma|arquitetura|do zero|completo|m[óo]dulos?|microsservi[çc]os?)\b/i; // vale só em pedido de programação

export function classificar(texto: string, { comImagem = false, comArquivo = false, tamanhoAnexos = 0 } = {}): Classificacao {
  const t = texto.trim();
  const palavras = t ? t.split(/\s+/).length : 0;
  const motivos: string[] = [];
  const marca = (m: string) => { motivos.push(m); return true; };
  const forte = CODIGO_FORTE.test(t);
  const fracos = new Set((t.match(CODIGO_FRACO) ?? []).map((p) => p.toLowerCase())).size;
  const front = FRONT.test(t), back = BACK.test(t) || (BACK_FRACO.test(t) && (forte || fracos > 0));
  const software = forte || CODIGO_CONTEXTO.test(t) || fracos >= 2 || (fracos > 0 && (front || BACK.test(t)));
  const material = palavras > 300 && !t.includes('```'); // texto colado grande, sem ser código

  let tarefa: Tarefa;
  if (comImagem) { tarefa = 'visao'; marca('tem imagem'); }
  else if (ETAPAS.test(t) && marca('pedido em etapas')) tarefa = 'etapas';
  else if (material && marca('analisa material colado')) tarefa = 'analise';
  else if (CONVERSA.test(t) && palavras <= 25 && !forte && marca('conversa')) tarefa = 'conversa';
  else if (SQL.test(t) && marca('fala de SQL')) tarefa = 'sql';
  else if (PEDE_TEXTO.test(t) && !t.includes('```') && marca('pede um texto')) tarefa = 'escrita';
  else if (ESCRITA.test(t) && !software && !t.includes('```') && marca('pede um texto')) tarefa = 'escrita';
  else if (RACIOCINIO.test(t) && !forte && !CODIGO_CONTEXTO.test(t) && marca('pede raciocínio')) tarefa = 'raciocinio';
  else if (palavras <= 12 && PERGUNTA.test(t) && !PEDE_EXPLICACAO.test(t) && !software && !back && !front && marca('pergunta curta')) tarefa = 'objetiva';
  else if ((front || (software && FRONT_FRACO.test(t))) && marca('fala de interface')) tarefa = 'frontend';
  else if (back && marca('fala de servidor')) tarefa = 'backend';
  else if (software && marca('fala de código')) tarefa = 'codigo';
  else if ((comArquivo || tamanhoAnexos > 2000 || (ANALISE.test(t) && MATERIAL.test(t))) && marca('analisa material')) tarefa = 'analise';
  else if (palavras <= 4 && !PERGUNTA.test(t)) tarefa = 'conversa';
  else { tarefa = 'geral'; marca('assunto geral'); }

  // complexidade: tamanho do pedido e do material, e quantos sistemas ou requisitos ele envolve
  const requisitos = (t.match(/(^|\n)\s*([-*•]|\d+[.)])\s/g) || []).length;
  const pedeSistema = SOFTWARE.has(tarefa) && SISTEMA.test(t) && /\b(crie|construa|desenvolva|projete|implemente|fa[çc]a)\b/i.test(t);
  let complexidade: 1 | 2 | 3 = 1;
  if (palavras > 40 || requisitos >= 2 || tamanhoAnexos > 4000 || tarefa === 'raciocinio' || tarefa === 'etapas') complexidade = 2;
  if (palavras > 150 || requisitos >= 5 || tamanhoAnexos > 30_000 || pedeSistema) complexidade = 3;
  if (tarefa === 'conversa') complexidade = 1;
  if (pedeSistema) marca('pede um sistema inteiro');

  const importante = IMPORTANTE.test(t);
  if (importante) marca('a pessoa disse que é importante');
  const incerta = INCERTA.test(t);
  if (incerta) marca('pergunta com decisão ou dúvida');
  return { tarefa, complexidade, importante, incerta, motivos };
}
