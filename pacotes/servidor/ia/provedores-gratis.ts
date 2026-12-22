// Provedores grátis que o Gyde conecta direto, sem o FreeLLMAPI. Cada um fala o formato da OpenAI e entra pelo
// adaptadorOpenAI (adaptadores.ts). A chave fica no .env, só com o NOME aqui.
// Regras conferidas nas páginas oficiais em 08/11/2026 (links em docs/inteligencia.md). Os textos só dizem o que foi
// confirmado: nada de limite inventado, nada sobre dados que a fonte oficial não diz.
export interface ProvedorGratis {
  id: string; nome: string; url: string; chaveEnv: string; linkChave: string; formatoChave: RegExp; prefixo: string;
  artigo: string; de: string; // para o texto sair certo: "a NVIDIA" / "da NVIDIA", "o Google" / "do Google"
  naTela: boolean; // Mistral só entra na avaliação: o plano grátis dele não inclui a API para quem cria conta agora
  papel: 'inicial' | 'opcional';
  descricao: string;
  avisos: string[];
  naoAceita?: string[];
  prefixoAntigo?: string; // como começam as chaves de antes, que ainda valem
  dicaRecusa?: string; // o que mais pode ter acontecido quando a empresa recusa a chave
  leImagens?: RegExp; // modelos que leem imagens segundo o provedor: entram de reserva mesmo sem medição
  soModelos?: RegExp; // provedor que também vende modelos: só estes entram na fila e no teste da chave
}

export const AVISO_IDADE = 'A chave precisa ser criada por alguém com 18 anos ou mais, como um responsável ou professor. É o que as regras dessas empresas exigem.';

export const PROVEDORES_GRATIS: ProvedorGratis[] = [
  {
    id: 'nvidia', nome: 'NVIDIA', artigo: 'a NVIDIA', de: 'da NVIDIA', url: 'https://integrate.api.nvidia.com/v1', chaveEnv: 'NVIDIA_API_KEY',
    linkChave: 'https://build.nvidia.com/settings/api-keys', formatoChave: /^nvapi-[A-Za-z0-9_-]{20,}$/, prefixo: 'nvapi-', naTela: true, papel: 'inicial',
    descricao: 'Tem vários modelos e funcionou bem nos nossos testes, inclusive na Forja.',
    avisos: ['É um teste grátis da NVIDIA: as regras e os limites podem mudar, e a NVIDIA pode encerrar o teste.'],
    leImagens: /-vl\b|omni|inkling/, // em 22/12/2026 a leitura de imagens dela estava fora do ar (503) e não deu para medir
  },
  {
    id: 'google', nome: 'Google AI Studio', artigo: 'o Google', de: 'do Google', url: 'https://generativelanguage.googleapis.com/v1beta/openai', chaveEnv: 'GEMINI_API_KEY',
    linkChave: 'https://aistudio.google.com/apikey', naTela: true, papel: 'inicial',
    // desde 28/05/2026 toda chave criada no AI Studio é do tipo novo, que leva até um minuto para valer (aistudio.google.com/docs/api-key)
    formatoChave: /^(AQ\.|AIza)[0-9A-Za-z_-]{30,}$/, prefixo: 'AQ.', prefixoAntigo: 'AIza',
    dicaRecusa: 'Se você acabou de criar a chave, espere um minuto e teste de novo: ela demora um pouco para valer.',
    descricao: 'Usa a sua conta Google e funcionou bem nos nossos testes, inclusive na Forja.',
    avisos: ['Privacidade: no plano grátis, o Google pode usar o que você envia para melhorar os produtos dele, e pessoas podem ler essas conversas. Não mande dados pessoais nem confidenciais.'],
  },
  {
    id: 'groq', nome: 'Groq', artigo: 'o Groq', de: 'do Groq', url: 'https://api.groq.com/openai/v1', chaveEnv: 'GROQ_API_KEY',
    linkChave: 'https://console.groq.com/keys', formatoChave: /^gsk_[A-Za-z0-9]{20,}$/, prefixo: 'gsk_', naTela: true, papel: 'opcional',
    descricao: 'Deixa o chat mais rápido, serve de reserva e é quem faz a pesquisa na internet.',
    avisos: [],
  },
  { // limites, idade e privacidade conferidos em openrouter.ai/docs (faq, provider-logging) e /terms em 21/12/2026
    id: 'openrouter', nome: 'OpenRouter', artigo: 'o OpenRouter', de: 'do OpenRouter', url: 'https://openrouter.ai/api/v1', chaveEnv: 'OPENROUTER_API_KEY',
    linkChave: 'https://openrouter.ai/settings/keys', formatoChave: /^sk-or-v1-[A-Za-z0-9]{32,}$/, prefixo: 'sk-or-v1-', naTela: true, papel: 'opcional',
    descricao: 'Mais uma reserva para quando os outros chegam ao limite. O Gyde usa só os modelos grátis dele.',
    avisos: ['Sem comprar créditos, são 50 pedidos grátis por dia. Alguns modelos grátis só respondem se você permitir, na conta do OpenRouter, que a empresa do modelo treine com o que você envia: não mande dados pessoais.'],
    soModelos: /^[a-z0-9-]+\/(?!.*(toolcall|-\d(\.\d)?b)).+:free$/, // sem os que só chamam ferramentas e os muito pequenos
  },
  {
    id: 'mistral', nome: 'Mistral', artigo: 'o Mistral', de: 'do Mistral', url: 'https://api.mistral.ai/v1', chaveEnv: 'MISTRAL_API_KEY',
    linkChave: 'https://console.mistral.ai/api-keys', formatoChave: /^[A-Za-z0-9]{32}$/, prefixo: '', naTela: false, papel: 'opcional',
    descricao: 'Só para as avaliações: o plano grátis atual do Mistral não inclui a API.',
    avisos: [],
  },
];

// Endereço de cada provedor. GYDE_URL_<ID> troca o endereço, só para os testes apontarem para um provedor falso.
export const urlDe = (p: ProvedorGratis) => process.env[`GYDE_URL_${p.id.toUpperCase()}`] || p.url;
