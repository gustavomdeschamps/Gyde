# Novidades do Gyde

As extensões seguem a versão do app desde a 2.1.0. Histórico da extensão do VS Code:
[pacotes/extensao-vscode/CHANGELOG.md](pacotes/extensao-vscode/CHANGELOG.md).

## 2.13.0

### Abertura nova
- Curta e só do Gyde: uma luz percorre a trilha do logo e termina na tela de entrada, em poucos segundos. Um clique ou uma
  tecla pula, e dá para rever em Configurações > Geral. O vídeo antigo, de 72 segundos e 13 MB, saiu.

### Movimento
- A resposta chega sem piscar: negrito, link e tabela pela metade não aparecem mais quebrados, e o texto que você selecionou
  continua selecionado. A tela acompanha o texto só enquanto você está no fim da conversa.
- Enquanto o Gyde pensa, uma luz percorre a trilha do logo, com o que ele está fazendo ao lado.
- Perguntas, conversas da lista, abas, menus, anexos, janelas e avisos entram e saem com movimento curto. Quem pede menos
  movimento no Windows vê tudo parado, já no lugar.
- A troca de tema é suave, e o questionário do começo anda para o lado de quem avança ou volta.

### Respostas
- Dá para anexar Word, Excel e PowerPoint, escolhendo, arrastando ou colando. Tabelas mantêm as colunas, e o arquivo é lido no
  seu computador. Formato antigo (.doc, .xls, .ppt) e arquivo com senha ganham um aviso que explica o que fazer.
- Fórmulas de matemática e de química aparecem desenhadas, e não como código. Preços ("R$ 10") continuam como texto, e copiar
  leva o que o modelo escreveu.
- O Gyde não esquece mais o documento na segunda pergunta. Antes, depois da primeira resposta, só o começo do arquivo ia junto;
  agora vão as partes que falam da pergunta. Numa comparação com 29 perguntas sobre documentos do projeto, a parte certa ia
  junto em 4 e passou a ir em 27, também quando a pergunta vem cheia de outras palavras. A pesquisa na internet escolhe os trechos das páginas do mesmo jeito.
- Quando um modelo demora para começar, o Gyde chama outro ao mesmo tempo e fica com quem escrever primeiro. Antes você
  esperava o primeiro desistir, o que levava até 45 segundos.
- O mesmo modelo pode responder direto ou pensar antes. O Gyde usa o jeito que foi melhor nas medições de cada tipo de
  pedido, e avisa na tela quando o modelo está pensando.
- Quando mais de um modelo participa de uma resposta, o Gyde mostra o nome deles, e não só "um 2º modelo".
- A escolha dos modelos foi medida de novo em 22/12/2026, com 40 tarefas (antes eram 25), inclusive assuntos gerais e
  leitura de imagens: erro num print, gráfico e exercício com figura. Os números estão em
  [docs/avaliacao](docs/avaliacao/README.md#modelos-em-40-tarefas-22122026).
- A fila de modelos nunca fica com uma empresa só quando outra também pode responder, e não gasta dois lugares com o mesmo
  modelo da mesma empresa.

### Chaves
- Dá para guardar mais de uma chave da mesma empresa: uma em uso e as outras de reserva. Se a empresa recusar a primeira, a
  reserva responde na mesma pergunta. As chaves não somam limites: isso contornaria as regras dos planos grátis.
- Conectar IA mostra quando a chave salva foi recusada e já traz o campo para colar outra. "Testar de novo" confere todas.
- Chave repetida em várias linhas do `.env` não se perde mais: antes só a última linha valia.
- Quando a empresa recusa a chave, o aviso na conversa diz o que fazer, em vez de "O provedor nvidia respondeu 403".

### Banco de dados
- A busca nas conversas acha também sem acento ("funcao" acha "função") e, a partir de 3 letras, não lê
  mais todas as mensagens.
- A lista de conversas, a Forja e os acessos têm índices: as consultas de todo dia não leem mais a tabela inteira.
- Salvar uma mensagem não espera mais o disco a cada vez. Se o banco estiver ocupado, o Gyde espera em vez de dar erro.
- Uma cópia automática por dia, com as 5 mais recentes guardadas no seu computador. Dá para voltar a uma delas em Configurações >
  Privacidade e dados. Conversas apagadas continuam nessas cópias até elas darem lugar a outras.
- Apagar uma conversa da Forja apaga também as cópias do Desfazer dela, e as que tinham sobrado saem na atualização.

### Correções
- HTML escrito numa resposta não leva mais estilo nem classes do app: uma resposta, ou uma página pesquisada por ela, não consegue
  cobrir a tela nem imitar os botões do Gyde.
- As licenças do Gyde e do que ele usa agora vão dentro do app instalado.
- "Apagar todas as conversas da Forja" apaga todas. Antes ficavam as que não cabiam na lista de 50.
- Pergunta feita enquanto o Gyde ainda está abrindo é enviada e fica na tela. Num computador lento, ela podia se perder.
- Pedido feito à Forja enquanto a conversa dela ainda está abrindo não esconde mais as abas, os botões e o histórico.
- Abrir a Cidade logo depois de a Forja mexer nos arquivos não repete mais os mesmos avisos sem parar.
- Subir para reler enquanto a resposta chega sempre solta a tela. Num computador lento, o texto novo podia puxar de volta.
- Na busca de conversas, um resultado antigo que chega atrasado não aparece mais no lugar do novo.
- Em janela pequena, a tela inicial abre do começo, e não rolada até o fim. No celular, o texto de exemplo do campo de pergunta
  cabe em uma linha.
- "Gerar de novo" pesquisa outra vez quando a pesquisa pedida no botão tinha falhado.
- Pedir pesquisa junto com uma imagem agora traz o aviso de que o Gyde não pesquisou, em vez de ignorar o pedido.
- Só com chaves coladas em Conectar IA, sem o FreeLLMAPI, agora também funcionam a memória, o "Mostrar o erro" e o agente
  do navegador. Antes eles só procuravam os modelos do FreeLLMAPI.
- Modelos que raciocinam antes de responder não ficam mais mudos: o limite curto acabava no raciocínio, e o título e a
  revisão da resposta podiam voltar vazios.
- A resposta que um modelo escreve no campo do raciocínio agora aparece. Antes o Gyde dizia "A IA respondeu vazio", jogava
  fora uma resposta certa e trocava de modelo.
- Conectar IA aceita as chaves novas do Google, que começam com `AQ.`. Antes o Gyde dizia que não era uma chave do Google.
- Um modelo travado não reprova mais uma chave boa: o teste passa para o próximo modelo.
- Imagem enviada sem nenhuma IA que leia imagens: o aviso diz isso e o que conectar, em vez de "A IA ainda não está conectada".
- O Gyde conta o tempo até a pessoa ver texto e descansa o modelo que aceita o pedido e não escreve nada. Antes, bastava
  ele aceitar para contar como rápido.

## 2.12.0

### Para qualquer assunto
- O Gyde não é mais só de programação: reconhece e responde pedidos de estudo, escrita, planejamento, saúde, dinheiro,
  viagem e outros, com instruções próprias. O agente que constrói projetos continua igual.

### Pesquisa com as fontes conferidas
- Botão **Pesquisar** (ou "pesquise na internet..."). A resposta traz números que abrem a página usada.
- Embaixo dela, frase por frase: a fonte confirma, diz outra coisa, não basta ou ficou sem fonte, com o trecho da página. O
  trecho precisa existir na página, e quem julga é um modelo diferente do que escreveu. A conferência também pode errar.
- Usa a chave grátis do Groq; sem ela, pesquisa na Wikipédia. No modo "Só offline" não há pesquisa.
- Perguntas curtas sobre o que muda (versão atual, notícia, cotação) pesquisam sozinhas.

### Mais modelos
- **OpenRouter** em Conectar IA, opcional. Só os modelos grátis dele são usados.

### Correções
- O selo "conferida por um 2º modelo" e o modo Pro podiam usar o mesmo modelo duas vezes, quando ele aparecia com outro
  nome em outro provedor. Agora vale o modelo real.
- Imagens de outros sites numa resposta viram link: antes carregavam sozinhas e podiam avisar o site de fora. O servidor também barra as que vêm em HTML.

## 2.11.0

### Segurança (atualize)
- O Gyde do seu computador só atende por 127.0.0.1 ou localhost. Antes, um site malicioso aberto no navegador podia
  apontar o próprio endereço para o seu computador e falar com o Gyde.
- A Forja roda sem perguntar só comandos conhecidos de testar, compilar, conferir e ler. O resto pede o seu OK (antes
  passavam direto `npx`, `git checkout .`, `git stash`, `copy /y` e gravações disfarçadas em arquivo).
- O `.env` não pode mais ser lido por outros nomes do mesmo arquivo no Windows.
- Modo público: refazer o cadastro pendente de outra pessoa não troca mais a senha que ela confirma.
- Dependências atualizadas (Electron 45.8.2, Vite 6.4.6): nenhum problema conhecido no que vai no app. Restam avisos em
  duas ferramentas usadas só para gerar o instalador, ainda sem versão corrigida compatível.

### Seu trabalho não se perde
- "Gerar de novo" e "Editar" só trocam a resposta antiga quando a nova existe. Se a IA falhar, a conversa volta como estava.
- Desfazer não apaga mais o que você escreveu nos arquivos enquanto a Forja trabalhava. Arquivo com mais de 2 MB, que
  não cabe no Desfazer, pede o seu OK antes.
- A Forja não estraga mais os acentos de arquivos antigos (Windows-1252): ela recusa e explica o que fazer.

### Correções
- Resposta que para no meio (queda ou limite de tamanho do modelo) sai com aviso, e o aviso fica salvo.
- Código comum, como `senha = campo.value`, não vira mais "[segredo removido]" para o modelo.
- Comando que deixa um programa ligado em segundo plano não prende mais a tarefa.
- Num computador ocupado, código certo não é mais acusado de "não terminou em 3 segundos".
- Executar Python sem internet explica o motivo em vez de carregar para sempre.
- Arquivos do projeto em pastas chamadas `users` ou `windows` não bloqueiam mais os comandos.
- Um endereço malformado no Ao vivo não derruba mais o Gyde, nem um cookie estragado de outro programa.

### Interface
- Copiar, Executar e Passo a passo funcionam também nos blocos de código da Forja e das Skills. Botão novo para quebrar
  linhas longas.
- A Forja mostra quantas linhas entraram e saíram de cada arquivo e abre a diferença com um clique.
- Subir para ler enquanto a Forja trabalha não puxa mais a tela para o fim. Esc para a tarefa.
- Sem IA conectada, o rodapé avisa (antes dizia "Online").
- No celular, o nome do projeto, os botões do código e a aba escolhida nas Configurações não ficam mais cortados.

## 2.10.0

Inclui a 2.9.0 (Cidade e Ao vivo, abaixo), que não teve instalador próprio: a revisão crítica achou problemas de
segurança na conferência de código, presentes desde a 2.5.0, e a correção saiu junto, nesta versão.

### Segurança: conferência de código isolada de verdade (atualize)
- O código JavaScript das respostas agora roda num contexto vazio (sem require, process, rede, timers nem geração de
  código por texto), dentro de um processo sem acesso a disco e outros programas e com memória limitada. Antes, um
  bloco de código podia derrubar o servidor com saída muito grande, e o JavaScript tinha acesso à rede.
- **No app instalado, a conferência de JavaScript provavelmente não rodava nada e dizia "rodei e não deu erro".**
  Agora usa o Node que vem no Gyde.exe, com uma prova na primeira vez: se ele não executar, a conferência fica
  desligada em vez de afirmar o que não fez. Conferido com o Gyde.exe empacotado.
- O Python deixou de ser conferido sozinho: o filtro de texto dava para contornar e não há como isolar o Python o
  bastante aqui. O botão Executar continua (roda no navegador, e quem decide rodar é você).
- "Verificado" na Forja só conta teste, build ou lint (antes, até `echo ok` contava).
- O GYDE.md por atalho para fora do projeto não é lido; o endereço de teste da atualização automática é interpretado
  de verdade (só 127.0.0.1/localhost).

### Outras correções da revisão
- "Comparar respostas" ficou cego de verdade: os dois lados passam pelo mesmo acabamento e pela mesma conferência.
- O Diagnóstico não trava mais o servidor enquanto procura o Python e o git.
- As ruas da Cidade entendem `./x.js` apontando para `x.ts` e os atalhos `@/`, `~/` e `$lib/`.
- A medição do guia de estilo diz com clareza que o ganho vem quase todo da conferência do código, não só do guia.

### Site e documentação
- Tutorial animado gravado do app de verdade (27 s, 0,3 MB), feito por um gerador de GIF próprio, sem dependência nova.
- Site e README com perguntas frequentes e limitações atualizadas; GitHub Pages ligado.

### Limpeza
- Saíram uma imagem que nenhum documento usava, o tema escuro da captura do Diagnóstico e o componente `Icone.svelte`,
  que nada importava (apontado pela própria Saúde do projeto).

## 2.9.0

### Cidade: quem depende de quem, e a saúde do projeto
- **Ruas de dependência:** o Gyde lê as importações entre os arquivos (JavaScript e TypeScript, Python, CSS, HTML e
  caminhos citados em package.json e manifest.json), sem rodar o projeto. Na cidade, as ruas do prédio escolhido
  aparecem em destaque e o cartão diz o que ele importa e quem usa ele; o botão **Dependências** mostra todas.
  São linhas finas, desenhadas de uma vez, para continuar leve em placa de vídeo integrada.
- **Saúde do projeto:** arquivos de código e linhas, testes, arquivos grandes (com atalho para pedir à Forja que
  divida), dependências em ciclo, código que ninguém importa (com o aviso de conferir antes de apagar) e os mais
  alterados no git. Código de terceiros copiado para o projeto fica de fora.
- Na cópia do código do Gyde (353 arquivos), ler as ruas e a saúde soma 105 ms (mediana de 5) à leitura da cidade.

### Ao vivo
- Num projeto com ferramenta conhecida na raiz (Vite, Next.js, Angular...), o Ao vivo recomenda o servidor dela antes de
  servir o index.html como site pronto. Conferido com projetos de verdade (`ferramentas/conferir-ao-vivo.mjs`): site de
  HTML, Vite, Next.js 15 e programa Python de console, 4 de 4 funcionando (o Vite e o Next.js com o npm install, que
  precisa de internet).

## 2.8.0

### Primeiro uso
- **Primeiros passos** na tela inicial: conectar a IA (com o teste da chave), conectar a pasta de um projeto e fazer a
  primeira pergunta, com um exemplo pronto. Cada passo é marcado pelo que aconteceu de verdade; dá para esconder.
- **Diagnóstico** (Configurações > Geral): confere o banco, a pasta de dados, o espaço livre, se a IA responde de
  verdade (um pedido mínimo), o Python e o git, e diz o que fazer em cada item.
- **Atualização automática testada de verdade:** o teste de instalação instala uma versão antiga, deixa o app achar a
  versão nova num servidor local, baixar e instalar sozinho, e confere que as conversas continuam. Passou no Windows 11.

### Correções
- O teste de instalação guarda e devolve os atalhos de um Gyde já instalado no computador.

## 2.7.0

### Qualidade, segurança e desempenho
- **Dependências:** `npm audit` sem avisos (era 14 moderados, todos em ferramentas de build e lint; o minimatch dentro
  do electron-builder foi trocado pela versão corrigida, e o instalador continua sendo gerado).
- **Licenças:** os pacotes do Gyde declaram a licença MIT, e os 65 pacotes de terceiros que vão dentro do app estão em
  [LICENCAS-DE-TERCEIROS.md](LICENCAS-DE-TERCEIROS.md), com um teste que falha se a lista ficar desatualizada ou se
  entrar uma licença que não permite distribuir junto.
- **Apagar com segurança no próprio app:** anexos da Forja e a cópia de restauração pendente são apagados só se forem
  a pasta esperada, dentro da base certa, sem seguir atalho ou junction (antes era uma remoção recursiva comum).
- **Limpeza:** o `limpar-antigos.ps1` pula pastas temporárias que sejam cópias de trabalho do git.
- **Acessibilidade:** a auditoria do axe-core passa também por telas com conteúdo (conversa com resposta, Comparar
  respostas, Forja com tarefa feita, página de skill), nos temas claro e escuro.
- **Desempenho medido** (`ferramentas/medir-desempenho.mjs`, n = 5, sem a placa de vídeo real): abrir o app 1,2 s,
  Cidade com 270 prédios no primeiro quadro em 0,84 s e 0,9 ms de CPU por quadro, Ao vivo 0,22 s. Detalhes e ressalvas
  em [docs/avaliacao](docs/avaliacao/README.md).
- **Testes instáveis:** levantamento das falhas do CI e das causas em [docs/testes-instaveis.md](docs/testes-instaveis.md).

## 2.6.0

### Forja: o que ela afirma é conferido
- **Verificação depois da última mudança:** embaixo da resposta, uma linha diz "Verificado" (um teste, build ou lint
  rodou sem erro depois da última mudança), "Verificação falhou" ou "Não verificado". A Forja conhece os comandos do
  projeto (`npm test`, `npm run build`, `npm run lint`) e pede para rodá-los antes de terminar. Se o último deu erro,
  ela pede uma vez para corrigir ou explicar.
- **Afirmações sem base viram aviso:** se a resposta disser que os testes passaram sem que isso tenha acontecido (ou
  que nada mudou quando mudou), aparece "Conferido pelo Gyde" com o que de fato houve.
- **Sem laço:** a mesma ação que falha de novo recebe um aviso para mudar de caminho; 3 rodadas seguidas presas
  encerram a tarefa com a explicação.
- **Argumentos conferidos:** cada ação da IA tem os campos conferidos antes de rodar; faltando algo, a IA recebe o
  erro e um exemplo do formato certo.
- **GYDE.md:** instruções do projeto para a Forja (como rodar, testar, estilo), lidas em toda tarefa, abaixo das
  regras de segurança e sem segredos.
- **@arquivo e comandos /:** no campo, `@` lista os arquivos do projeto; `/` mostra `/testes`, `/corrigir`,
  `/explicar`, `/revisar`, `/gyde-md` e `/desfazer`.
- **Desfazer por arquivo:** cada arquivo do resumo da última tarefa tem o seu botão de desfazer.
- **Conferência de site:** em pedidos de design, site ou acessibilidade, a Forja confere o contraste das cores (no
  tema claro, com degradês), `lang`, `alt` e a meta viewport dos arquivos que mudou, e pede a correção antes de terminar.
- **Medição** (NVIDIA + Groq): pequenos e difíceis seguem em 12/12 (3 execuções de cada cenário, iguais à 2.5.0). No
  cenário novo "redesenhar site" (build, axe-core sem violação séria, caber em 375 px, mudança além da paleta), com a
  conferência 5/6 contra 4/6 sem ela, +17 pontos, intervalo de 90% de -17 a +50: tendência, ainda incerto. Detalhes
  em [docs/avaliacao](docs/avaliacao/README.md).

### Testes
- O teste da Loja de skills repete o clique em "Ver e instalar" até o diálogo abrir (falhou uma vez no Windows do CI).

## 2.5.0

### Respostas mais diretas, e o código conferido antes de chegar
- **Guia de estilo** ([docs/guia-de-estilo.md](docs/guia-de-estilo.md)) nas instruções da IA: começa pela resposta,
  sem "Claro!" nem "Espero ter ajudado", tamanho de acordo com o pedido, nível de quem pergunta, listas só quando
  ajudam, código sempre em bloco, pedido ambíguo respondido pela leitura mais provável (dizendo qual), nunca inventar
  que testou ou que deu certo.
- **O Gyde roda o código da resposta antes de entregar** (JavaScript numa área sem acesso a arquivos e programas;
  Python só código que não mexe no sistema, se houver Python no computador). Deu erro: pede a correção ao modelo, no
  máximo 2 vezes, e avisa numa linha ("Código conferido: a primeira versão deu erro ao rodar e foi corrigida"). Se não
  conseguir corrigir, entrega com o aviso "Atenção: rodei o código e deu erro". Blocos que mostram um erro de propósito
  não rodam.
- **Acabamento do texto**: fecha bloco de código esquecido aberto, tira pedido de desculpas vazio, parágrafo repetido e
  fecho de cortesia, sem tocar no código.
- **Medição** com 40 pedidos separados, guia novo contra o anterior, mesmos modelos: nota 99% contra 97% (+3 pontos,
  intervalo de 90% de +1 a +4, n = 80 por lado). O código das respostas rodou em 98% contra 87% (n = 45). Começar
  pela resposta e não usar fórmulas já estavam em 100% antes. Detalhes em [docs/avaliacao](docs/avaliacao/README.md).

### Seu voto ajusta o jeito de responder (só no seu computador)
- Polegar para cima ou para baixo em cada resposta.
- **Comparar respostas** (botão ao lado do seletor de modelo): a mesma pergunta respondida por duas versões do Gyde,
  lado a lado e sem dizer qual é qual; depois do voto a tela revela as duas e mostra o placar.
- Os votos ficam só no banco local. `node ferramentas/resumir-votos.mjs` resume os votos e sugere ajustes no guia.

### Chat
- Atalhos: Esc para a resposta, Ctrl+Shift+C copia a última resposta, Ctrl+Shift+O abre uma conversa nova (a lista de
  atalhos aparece na tela inicial).
- Botão "Ir para o fim" quando você sobe para ler, em vez de a tela pular sozinha.
- Enquanto o Gyde confere o código, uma linha embaixo da resposta avisa que ainda não terminou.
- Títulos das conversas mais concretos (2 a 6 palavras sobre o assunto).

## 2.4.1

### Medição por resultado: só fica o que ajuda de verdade
- A medição da 2.4.0 conferia sobretudo se a resposta seguia o formato da própria skill. A nova usa 38 tarefas separadas
  (não usadas para escrever as skills) e confere o resultado: o código roda com testes escondidos, a consulta SQL devolve
  o certo, a página passa no axe-core, os comandos de git funcionam num repositório de teste. 5 execuções com e 5 sem
  cada skill e cada agente, com intervalo de incerteza.
- **Das 40 skills medidas, 5 melhoraram o resultado e ficaram:** changelog-versoes (+40 pontos), banco-no-codigo (+25),
  estatistica-basica (+20, não repetido numa rodada anterior), regex (+15, tendência) e acessibilidade-web (+7).
- **35 saíram:** 30 porque o modelo já acertava 100% sem elas, 5 porque ficaram iguais ou piores (algumas depois de
  reescritas). Elas continuam no histórico do git (versão 2.4.0).
- **Agentes:** Depurador, Testador, Revisor de segurança, Explicador para iniciantes, Documentador e Designer não
  melhoraram o resultado e saíram. Fica o Planejador, que não tem como ser medido por resultado.
- As 16 skills sem tarefa de resultado possível continuam, marcadas "Sem teste de resultado". Pacotes com menos de 2
  skills e categorias vazias saíram.
- O cartão de cada skill mostra a nota com e sem ela, as execuções e o intervalo; "tendência" quando ainda é incerto.
- Os números e as 6 correções feitas na própria medição estão em [docs/avaliacao](docs/avaliacao/README.md).

### Design
- Os pontos da Forja pensando sobem e descem em onda em vez de piscar (e ficam parados com menos movimento); o destaque
  de "Mostrar o erro" e os detalhes da Cidade trocaram o brilho colorido por contornos e sombras neutras.

## 2.4.0

### Skills que fazem diferença
- **Catálogo por objetivo:** barra "Quero..." (escreva "fazer um site" e aparece o pacote "Criar um site"), 9 pacotes que
  instalam de uma vez as skills que trabalham juntas, "Para começar", "Mais instaladas" e filtro pelas 11 categorias.
- **56 skills** (44 novas), cada uma com passos, checklist, exemplo e erros comuns. Todas foram testadas na mesma tarefa
  com e sem ela (2 ou 3 execuções de cada lado) e cumpriram mais critérios com ela; o cartão mostra o resultado. Quatro
  não melhoraram na primeira medição e foram reescritas antes de entrar.
- **Só as partes necessárias entram no pedido:** passos e checklist sempre; exemplo e erros comuns se couberem (erros
  primeiro quando a mensagem fala de erro). No máximo 2 skills por mensagem, até 1.500 caracteres cada.
- A resposta mostra **Usando a skill X**; sem skill instalada do assunto, sugere a do catálogo que ajudaria.
- Tela de Skills refeita: cartões com ícone na cor da categoria, descrição de uma linha, selo, resultado do teste e
  Instalar ou Instalada, no computador e no celular, claro e escuro.

### Agentes especializados
- Depurador, Testador, Revisor de segurança, Explicador para iniciantes, Documentador, Designer de interface e
  Planejador: escolhidos por regras só quando o pedido precisa, sem chamada a mais, e mostrados na resposta. Todos
  cumpriram mais critérios com o papel na avaliação; Designer e Planejador deixam a resposta cerca de 2 vezes mais lenta.

### Ícones, sem emoji
- Um conjunto único de ícones (Lucide, licença ISC) no app, nas duas extensões e no site, com o mesmo traço e tamanho.
  Ícone decorativo fica escondido do leitor de tela; botão só com ícone tem nome acessível.
- Nenhum emoji ou caractere solto como ícone (como a marca de certo, a estrela ou o sinal de parágrafo) nas telas; as
  respostas da IA também perdem esses símbolos.

### Correções
- A Cidade mostra o arquivo que a Forja leu mesmo quando é aberta um instante depois (2.3.0).

## 2.3.0

### Forja
- A ação escrita no texto pelo modelo (`<tool_call>...`) vira ação, em vez de encerrar a tarefa no meio.
- Um texto que só anuncia o próximo passo ("Desculpe, vou ler os arquivos") não é mais aceito como resposta final.
- Contexto enxuto: o conteúdo dos arquivos mais prováveis do pedido (escolhidos com o mapa da Cidade: até 3 pequenos e até
  2 que eles importam) já vai no começo. Nas medições, a Forja passou a ler cerca de metade dos arquivos.
- Opção **Mostrar o plano da Forja antes de tarefas grandes** (Configurações > IA e modelos), desligada: a Forja escreve as
  etapas e espera você aprovar. Na medição, não acertou mais e usou mais rodadas.
- Avaliação com 4 cenários difíceis e testes escondidos. Os números estão em [docs/avaliacao](docs/avaliacao/README.md).

### Segurança dos scripts de limpeza
- Os scripts de limpeza só apagam o que está numa lista explícita de caminhos permitidos e nunca seguem atalhos
  (junction): o destino de um atalho fica intacto. Vale para as ferramentas do repositório e para o `limpar-antigos.ps1`.
  Um teste novo falha se algum deles apagar fora da lista.

## 2.2.0

### Novidades
- **"Pedir à Forja" na Cidade:** clique num prédio e o cartão do arquivo mostra **Pedir à Forja** ("Analise o arquivo X e
  sugira melhorias") e opções rápidas: explicar, simplificar, achar bugs e adicionar testes. Nos faróis (os arquivos que
  mais mudam) aparece também **dividir em partes menores**. O pedido só é escrito no campo da Forja: quem envia é você.
- **"Pedir à Forja" no VS Code:** botão direito num arquivo (no editor ou no Explorer), escolha o pedido e confira o texto.
  A extensão só guarda o pedido no app: ele aparece num cartão, **Abrir na Forja** abre a Forja daquela pasta com o pedido
  escrito e o envio continua sendo o seu clique. O token ganhou só essa rota, que não roda nada, não conecta pasta
  sozinha e não deixa ler nem apagar o pedido.
- **Avisos nas extensões logo ao abrir:** se a IA do app não está conectada, o painel já avisa no primeiro clique (antes da
  primeira pergunta); se o app está numa versão mais antiga que a extensão, o painel pede para atualizar o app.

### Correções
- **Parar no chat:** a resposta parcial às vezes sumia da tela ao clicar em **Parar** (a tela recarregava a conversa antes
  de o servidor gravar o que já tinha chegado). Agora quem encerra é o servidor, que grava e manda o fim pela mesma
  conexão. Era também a causa do teste automático que falhava de vez em quando.
- **Segurança da Forja:** a regra que impede escolher a pasta de dados do Gyde comparava caminhos de jeitos diferentes; com um
  nome curto do Windows (ex.: `RUNNER~1`) ou um atalho de pasta, ela deixava passar. Agora compara pelo caminho real e
  também recusa uma pasta que contenha os dados do Gyde (conversas, contas e chaves).
- Tela "Abrindo o Gyde": a barra de carregamento não desliza mais sem parar; só muda de brilho (e fica parada com "menos
  movimento" ligado).
- Página do Gyde: mais espaço dentro da tabela de resultados e prévia com imagem ao compartilhar o link.

### Repositório
- Modelos de issue em português (**Algo deu errado** e **Tenho uma ideia**), descrição e tópicos, e uma imagem de
  divulgação com a Cidade do código (`docs/imagens/divulgacao.jpg`).

## 2.1.0

### Novidades
- **Conectar IA sem programa extra:** em **Configurações > Conectar IA**, você cola uma chave grátis da **NVIDIA** ou do
  **Google** e o Gyde testa na hora (uma chamada de verdade) antes de salvar. O **Groq** é opcional: deixa o chat mais
  rápido e serve de reserva. A chave nunca volta para a tela depois de salva. O FreeLLMAPI continua em **Avançado**, para
  quem já usa. A tela avisa que a chave precisa ser criada por alguém com 18 anos ou mais, a regra de privacidade do
  plano grátis do Google e que o teste grátis da NVIDIA pode mudar.
- **Gyde 1 e Gyde 1 Pro:** a lista do chat mostra só as opções do Gyde. Quem escolhe o modelo de verdade é o roteador, que
  usa a lista de modelos ao vivo de cada provedor e as medições. Embaixo de cada resposta aparece o modelo que respondeu.
- **Inteligência multimodelo:** o Gyde entende o tipo de pedido e escolhe o modelo que foi melhor naquela tarefa nas
  avaliações, trocando sozinho se ele falhar ou estiver no limite. Em **Configurações > IA e modelos**: Rápido,
  Equilibrado (o padrão) e Capricho. Provedor novo entra por um arquivo ([docs/inteligencia.md](docs/inteligencia.md)).
- **Ao vivo para qualquer projeto:** o Gyde descobre como ligar o projeto (React, Vue, Vite, Next, Nuxt, Astro, Angular,
  site de HTML, Python, Java, C#, Go, Rust), mostra o comando exato e só roda depois do seu clique. Projetos web abrem ao
  lado da conversa (só em 127.0.0.1, numa porta livre); pasta de build pronta é servida com a raiz certa; programas de
  console mostram a saída ao vivo. Erros vêm explicados em português, com **Pedir à Forja para consertar**. Fechar o
  painel ou o Gyde encerra tudo o que o Ao vivo ligou, e um fechamento forçado é limpo na abertura seguinte.
- **Cidade do código:** a pasta conectada à Forja vira uma cidade em 3D (pasta = bairro, arquivo = prédio, altura =
  tamanho, cor = quantas vezes mudou no git, faróis nos mais alterados), com lista em texto como alternativa acessível.
  Quando a Forja lê, edita, cria ou apaga um arquivo, o prédio acende na hora. Roda em placa de vídeo integrada (desenha
  direto na tela); extras como o bloom só ligam sozinhos depois de uma checagem de segurança. **Copiar diagnóstico** junta
  placa de vídeo, checagens e tempos de quadro, sem dados pessoais.
- **Forja:** outro modelo lê as mudanças antes de terminar. Quem mexe nos arquivos é sempre um modelo só.
- **Passo a passo com a memória desenhada:** pilha de chamadas, listas, dicionários e objetos em caixas, com setas.
- **Mostrar o erro:** num print enviado no chat, um modelo com visão destaca a região do problema e explica.
- **Extensões 2.1.0** (VS Code e Chrome): só Gyde 1 e Gyde 1 Pro, o modelo que respondeu embaixo da resposta, e um aviso
  em português quando a IA do app ainda não está conectada. O token das extensões só serve para conversar.
- Página do Gyde em `docs/index.html`, com os números das medições de 09/11/2026.

### Removido
- Prática e tudo o que dependia dela: trilhas, exercícios, projetos guiados, plano de estudos, XP, desafio do dia, amigos
  e Turmas. O questionário de nível continua (Configurações > Geral) e adapta as respostas do chat. O progresso antigo não
  é apagado do banco, só deixa de aparecer.
- A prévia antiga do Ao vivo (só arquivos prontos, num endereço do próprio Gyde), substituída pelo Ao vivo novo.
- O vídeo tutorial de instalação, que mostrava o fluxo antigo com o FreeLLMAPI. O passo a passo com as telas atuais está
  no [COMO-INSTALAR.md](COMO-INSTALAR.md).

### Correções
- Uma chave do FreeLLMAPI errada fazia a tela voltar para o login. Agora aparece um aviso claro.
- Título de conversa não fica mais como "Nova conversa" quando um modelo está no limite.
- Conversas longas e imagens antigas não travam mais os modelos grátis: cada um recebe só a parte da conversa que importa.
- Erro 400 do Groq em pedidos da Forja (a ação vinha no lugar errado): agora é entendida.

## 2.0.1

Correções achadas pelo CI do GitHub (Windows, Linux e macOS), que agora passa nos três sistemas.

### Correções
- Chat: depois de **Parar** e abrir uma conversa nova, a resposta da conversa antiga podia aparecer na nova.
- Forja: uma pasta com nome curto do Windows no caminho (ex.: `C:\Users\RUNNER~1`) era tratada como "fora da pasta do
  projeto", e a Forja recusava arquivos comuns.
- Relatório de erro no Linux e no macOS: o nome do usuário aparecia nos caminhos copiados.
- Forja: pede uma vez para fazer o trabalho quando o pedido manda mudar algo e o modelo tenta terminar sem ter mudado
  nenhum arquivo nem rodado nenhum comando.

### Segurança
- O pacote `deepmerge` (usado só para gerar a interface) tinha o alerta GHSA-gcqx-w48m-w2h4, sem versão corrigida. Foi
  trocado por uma versão local com a mesma interface, que ignora `__proto__`, `constructor` e `prototype`.
  `npm audit`: 0 vulnerabilidades.

### Outros
- Vídeo de abertura recodificado (26 MB para 14 MB, sem perda visível): instalador 12 MB menor.
- Tutorial em vídeo com capturas reais da página do GitHub nos passos 2 e 3.

## 2.0.0

Reestruturação completa do código, instalador de verdade para o Windows, projetos guiados para todas as linguagens
do questionário, Forja mais cuidadosa e muitos testes novos. As telas continuam com a mesma cara.

### Novo
- **Instalador do Windows** (`Gyde-Setup-2.0.0.exe`): instala só para o seu usuário, sem administrador, sem terminal
  e sem Node.js; cria os atalhos no menu Iniciar e na Área de Trabalho e abre o Gyde no fim. Atualizar por cima
  mantém os dados; desinstalar pergunta antes de apagar os seus dados (e nunca apaga numa atualização).
- **App de desktop** (Windows): janela própria, abre e fecha o servidor sozinho (porta 3210 ou outra livre), uma
  instância só, tela "Abrindo o Gyde…", avisos com **Tentar de novo** e **Abrir o registro** quando algo falha,
  registro de diagnóstico sem chaves (Configurações > Geral > Registros do app), seletor de pasta nativo na Forja,
  dados em `%APPDATA%\Gyde` e atualização pelo GitHub. Configurado também para Mac (`.dmg`) e Linux
  (`AppImage`/`.deb`), ainda sem teste nesses sistemas.
- **Projetos guiados para as 10 tecnologias do questionário** (Python, JavaScript, Java, C/C++, C#, PHP, HTML e CSS,
  SQL, Kotlin e Lógica), com objetivo, pré-requisitos, arquivos iniciais, etapas, critérios conferidos pelo Gyde,
  dicas, explicação da solução e próximos desafios. Entram no plano de cada pessoa.
- **Vídeo tutorial de instalação** em `docs/tutorial/`, gravado com o instalador e o app reais.
- **Trazer os dados do Gyde antigo** para o app de desktop, na tela de entrada.
- **Cópia de segurança:** baixar e restaurar tudo (banco e imagens) em Configurações > Privacidade e dados.
- **Chaves pela tela:** a chave do FreeLLMAPI e a geração de imagens são configuradas em Configurações > IA e
  modelos (antes eram `.bat`).
- **Esqueci minha senha** no app de desktop, com confirmação numa janela do Windows.
- **Relatório de erro** para copiar (Configurações > Geral), sem conversas nem chaves.
- **Modo público** (servidor de uma turma): a tela esconde o que só o dono do servidor configura.

### Melhorias
- **Progresso de verdade na Prática:** exercício guiado só conta com a solução entregue, e etapa de projeto só conta
  (e só dá XP) quando passa nos critérios.
- **Forja:** não substitui um arquivo que não leu na tarefa, não troca um segredo real pelo marcador
  `[segredo removido]`, pede para rodar os testes quando mudou arquivos e ia terminar sem testar, sabe quais arquivos
  têm a ver com o pedido, quais são front-end e back-end, e quais têm mudanças suas ainda não salvas no git.
- **Avaliações com IA de verdade** em `ferramentas/avaliar-modelos.mjs` e `ferramentas/avaliar-forja.mjs`, com os
  resultados medidos em `docs/avaliacao/`.
- A tela nunca fica carregando para sempre: todo pedido ao servidor tem prazo e mensagem clara.
- Tudo em TypeScript estrito; interface em Svelte 5 com Vite; contratos (Zod) conferem cada resposta entre servidor
  e interface.
- Banco com migrações numeradas e cópia antes de cada atualização.
- Limite de tentativas de login guardado no banco (não zera ao reiniciar).
- O Gyde abre mais rápido: não espera mais a verificação do FreeLLMAPI e do Ollama para mostrar a tela.
- Contraste de cores e celular revisados (auditoria de acessibilidade WCAG 2.1 AA em todas as telas).
- Monorepo em `pacotes/` (servidor, interface, contratos, desktop e as duas extensões).

### Correções
- Forja: comandos com aspas chegavam deformados ao `cmd.exe` (`git commit -m "..."`, `node -e "..."`).
- Chat: depois de Parar, a conversa antiga podia voltar por cima de uma conversa nova.
- Prática de Python mostrava `true`/`false` em vez de `True`/`False`.
- Uso e limites quebrava se o FreeLLMAPI respondesse num formato diferente.
- `redefinir-senha.bat` e o ícone do atalho do instalador apontavam para caminhos antigos.

### Removido
- `iniciar.bat`, `instalar.bat` e `instalar.ps1`: o instalador substitui a instalação pelo código. Quem desenvolve usa
  `npm install`, `npm run build` e `npm start`.
- **"Instalar o Gyde como app" pelo navegador** (PWA): o atalho dependia de o servidor já estar aberto e abria abas
  repetidas. Quem ainda abre por ele recebe um aviso de como trocar pelo app de desktop.
- A pasta `configurar/` virou `ferramentas/` (e-mail do modo público, trocar senha pelo código, extensão do VS Code,
  avaliações).
- `configurar-chave`, `configurar-imagens` (substituídos pelas Configurações) e `configurar-voz`: a chave do Gemini
  que ele gravava nunca foi usada; a leitura em voz alta sempre usou a voz do Windows.

### Para quem atualiza
- O banco é atualizado sozinho na primeira abertura, com uma cópia antes em `data/copias-banco`.
- A extensão do Chrome mudou de pasta: recarregue a partir de `pacotes\extensao-chrome`.
- Quem usava pelo `iniciar.bat`: instale o app e, na tela de entrada, use **Trazer seus dados** apontando para a
  pasta antiga do Gyde. Depois remova o atalho antigo do navegador em `edge://apps`, se tiver.
