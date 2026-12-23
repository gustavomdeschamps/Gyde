<p align="center">
  <img src="docs/imagens/banner.jpg" alt="Gyde" width="100%">
</p>

<h3 align="center">A IA grátis, em português, que pesquisa e mostra o que a fonte confirma.</h3>

<p align="center">
  Pergunte sobre qualquer assunto e veja o que a fonte confirma · agente que constrói sozinho no seu projeto · o projeto
  ligado ao vivo e visto como uma cidade em 3D · app de desktop e extensões para VS Code e Chrome. De graça, no seu computador.
</p>

<p align="center">
  <img alt="Grátis" src="https://img.shields.io/badge/pre%C3%A7o-gr%C3%A1tis-2563eb">
  <img alt="Windows" src="https://img.shields.io/badge/Windows-10%20%7C%2011-1e3a8a">
  <img alt="Instalador" src="https://img.shields.io/badge/instalador-sem%20administrador-3b82f6">
  <img alt="Licença MIT" src="https://img.shields.io/badge/licen%C3%A7a-MIT-5b8cff">
  <img alt="Em português" src="https://img.shields.io/badge/idioma-portugu%C3%AAs-93c5fd">
</p>

<p align="center">
  <a href="COMO-INSTALAR.md"><b>Instalar (passo a passo)</b></a> ·
  <a href="#o-que-o-gyde-faz">O que ele faz</a> ·
  <a href="#forja-o-agente-de-c%C3%B3digo">Forja</a> ·
  <a href="#conectar-a-ia">Conectar a IA</a> ·
  <a href="#configura%C3%A7%C3%A3o-env">Configuração</a> ·
  <a href="#testes">Testes</a> ·
  <a href="#perguntas-frequentes">Dúvidas</a> ·
  <a href="#limita%C3%A7%C3%B5es-conhecidas">Limitações</a> ·
  <a href="https://gustavomdeschamps.github.io/Gyde/">Site</a>
</p>

<p align="center"><img src="docs/imagens/tutorial.gif" alt="Tutorial animado: primeiros passos, a primeira pergunta com o código conferido, a Forja corrigindo um projeto até o Verificado e a Cidade do código" width="88%"></p>
<p align="center"><small>Gravado do app de verdade, com a IA grátis conectada (27 s, sem som).</small></p>

---

## Por que o Gyde existe

Uma IA responde com a mesma segurança quando acerta e quando erra, e quem pergunta não tem como saber. Numa pesquisa, o
**Gyde** mostra as páginas que leu e diz, frase por frase, se **a fonte confirma**, **diz outra coisa**, **não basta** ou se ficou
**sem fonte**.

Ele nasceu para quem está aprendendo a programar, e isso continua: em vez de só entregar o código pronto, ele **mostra onde está o erro, explica o porquê e só depois corrige**,
no nível de quem está aprendendo. E quando você já sabe o que quer, a **Forja** (o agente de código do Gyde)
abre o seu projeto e faz o trabalho sozinha, como um desenvolvedor: escreve, testa, corrige e documenta.

O app roda **no seu computador** e usa os modelos de IA **grátis** da NVIDIA ou do Google, com uma chave que você
cria em 2 minutos. Suas conversas ficam só com você; só a pergunta vai para o serviço de IA que responde.

## O que o Gyde faz

### Pesquisa com as fontes conferidas
Clique em **Pesquisar** (ou escreva "pesquise na internet..."). O Gyde lê páginas, responde com números que abrem a
página usada e mostra um quadro embaixo da resposta:

- **A fonte confirma**, com o trecho da página;
- **A fonte diz outra coisa**, com o trecho para você comparar;
- **A fonte não basta**: a página fala do assunto, mas falta alguma parte;
- **Sem fonte**: o Gyde não achou essa frase nas páginas que leu.

O trecho mostrado precisa existir na página (isso é conferido por programa, não pela IA), e quem julga se ele basta é um
modelo diferente do que escreveu. Só as 14 primeiras frases são conferidas, conselhos e opiniões ficam de fora, e a tela diz
quantas frases ficaram sem conferência. A conferência é feita por IA e
**também pode errar**: para algo importante, abra a fonte. Num teste pequeno, com 36 frases sobre páginas inventadas, nenhuma das
20 erradas ou sem base foi confirmada
([medição](docs/avaliacao/README.md#conferência-das-fontes-21122026)). Sem um segundo modelo disponível, aparecem só as páginas, sem julgamento.

A pesquisa na internet usa a chave grátis do **Groq**. Sem ela, ou quando o limite dela acaba, o Gyde pesquisa só na
Wikipédia e avisa. Ele também pesquisa sozinho em perguntas curtas sobre o que muda (versão atual, notícia, cotação). Vão
para a busca a sua pergunta e as duas anteriores da conversa, sem as chaves e senhas que o Gyde reconhece. No modo "Só offline" não há pesquisa: nada sai do computador.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/imagens/pesquisa-escuro.jpg"><img src="docs/imagens/pesquisa.jpg" alt="Resposta do Gyde sobre a população de Curitiba, com as páginas do IBGE e as afirmações conferidas" width="88%"></picture></p>

### Chat para qualquer assunto
Estudar, escrever, planejar, decidir, programar: o Gyde reconhece o tipo de pedido e escolhe o modelo para ele.
Cole um erro ou um código. O Gyde aponta a linha, explica a causa e mostra a correção. Os blocos de Python e
JavaScript têm o botão **Executar**, que roda o código ali mesmo.

Anexe imagens, PDF, Word, Excel, PowerPoint ou arquivos de texto e pergunte sobre eles: em cada pergunta vão as partes que falam
dela. Fórmulas de matemática e de química aparecem desenhadas.

**Respostas diretas e código conferido.** A resposta começa pelo que você perguntou, sem "Claro!" nem "Espero ter
ajudado", no tamanho do pedido ([guia de estilo](docs/guia-de-estilo.md)). Antes de entregar, o Gyde roda o código
JavaScript da resposta isolado, sem acesso aos seus arquivos, à rede ou a outros programas; se der erro, pede a correção ao modelo (no
máximo 2 vezes) e diz isso numa linha embaixo da resposta. Polegar para cima ou para baixo em cada resposta, e
**Comparar respostas** mostra duas versões lado a lado, sem dizer qual é qual: os votos ficam só no seu computador.
Atalhos: Esc para a resposta, Ctrl+Shift+C copia a última, Ctrl+Shift+O abre uma conversa nova.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/imagens/respostas-escuro.jpg"><img src="docs/imagens/respostas.jpg" alt="Resposta do Gyde com uma função em JavaScript e a linha Código conferido embaixo" width="88%"></picture></p>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/imagens/chat-escuro.jpg"><img src="docs/imagens/chat.jpg" alt="Chat do Gyde explicando um erro de Python" width="88%"></picture></p>

### Passo a passo
O botão **Passo a passo** roda o código linha por linha e mostra o valor de cada variável a cada passo.
É o jeito mais fácil de entender um laço ou uma função.

<p align="center"><img src="docs/imagens/passo.jpg" alt="Passo a passo mostrando as variáveis linha por linha" width="88%"></p>

### Forja, o agente de código
O chat do Gyde com acesso a uma pasta do seu computador. A conversa funciona como no chat principal. A diferença
é que a Forja **trabalha nos arquivos de verdade**: lê o código, cria e edita arquivos, roda os testes até passarem
e documenta. Você não precisa saber comandos de terminal.

1. Abra a Forja e escreva o pedido (ou clique em **Conectar pasta do projeto**). A janela do Windows abre para você
   escolher a pasta (no app de desktop, a janela nativa); o servidor do Gyde, que roda no mesmo PC, passa a ter acesso só a ela.
2. A Forja identifica o projeto (tecnologias, quantidade de arquivos, comando de testes) e mostra isso no topo.
3. Cada ação aparece ao vivo (lendo, editando, executando), com o tempo que levou e as mudanças coloridas.
4. No fim vem um resumo, montado pelo servidor e não pelo texto da IA, com os arquivos **criados, alterados e
   apagados** e os **comandos rodados** com o resultado. Embaixo, uma linha diz se a mudança foi **verificada** (um
   teste, build ou lint rodou sem erro depois da última mudança), se a verificação falhou ou se nada foi verificado.
   Se a resposta da IA disser que os testes passaram sem isso, aparece um aviso "Conferido pelo Gyde".
5. Continue a conversa: o contexto do projeto e das mensagens anteriores fica guardado.

- **@arquivo e comandos:** no campo, `@` lista os arquivos do projeto e manda o conteúdo do escolhido junto do pedido;
  `/` mostra comandos prontos (`/testes`, `/corrigir`, `/explicar`, `/revisar`, `/gyde-md`, `/desfazer`).
- **GYDE.md:** um arquivo `GYDE.md` na raiz do projeto (ou em `.gyde/`) com como rodar, testar e o estilo do código. A
  Forja lê em toda tarefa, abaixo das regras de segurança do Gyde. `/gyde-md` pede para a Forja escrever um.
- **Desfazer:** o botão **Desfazer** (ou pedir "desfaça a última alteração") volta os arquivos ao que eram antes da
  última tarefa; no resumo, cada arquivo tem o seu botão para desfazer só ele. Arquivos que você editou depois ficam
  como estão, e a Forja avisa quais.
- **Sem laço:** se a IA repetir a mesma tentativa que falha, a Forja avisa para mudar de caminho e, se continuar,
  para e explica o motivo, em vez de gastar as rodadas e a sua cota grátis.
- **Trocar de projeto:** o nome da pasta no topo abre o menu com outra pasta e os projetos recentes.
- **Pasta guardada:** a conversa lembra a pasta mesmo depois de fechar o Gyde ou reiniciar o PC. Se a pasta sumir, a
  Forja diz o motivo real (movida ou apagada, unidade desconectada, sem permissão) e o botão **Reconectar pasta**
  aponta a conversa para o novo lugar, mantendo o histórico.
- **Anexos:** prints de erro, referências de layout ou arquivos de texto (clipe, Ctrl+V ou arrastar).
  As imagens vão para um modelo que enxerga.
- **Arquivos do projeto:** o botão de pasta no topo mostra tudo o que a Forja pode ver.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/imagens/forja-escuro.jpg"><img src="docs/imagens/forja.jpg" alt="Forja corrigindo um projeto e rodando os testes" width="88%"></picture></p>

**Segurança da Forja** (no código, não só nas instruções da IA):
- só mexe dentro da pasta escolhida, nem por `..`, caminho absoluto ou atalho que aponte para fora;
- nunca lê, envia ao modelo, edita ou apaga arquivos de senhas e chaves (`.env`, chaves SSH, `.pem`, `credentials`...);
- chaves e tokens que aparecerem em arquivos ou saídas viram `[segredo removido]` antes de ir para a IA e para a tela;
- os comandos não recebem as chaves do Gyde;
- comandos são classificados: os perigosos (formatar, desligar, mexer no sistema, ler senhas) são **bloqueados**;
  apagar arquivos, instalar pacotes, acessar a internet, mexer no Git remoto ou publicar **pedem a sua autorização**;
- botão **Parar** a qualquer momento (também encerra os comandos em andamento);
- a cópia dos arquivos usada pelo **Desfazer** fica só no banco local e nunca vai para a IA.

### Ao vivo: o seu projeto ligado
O botão **Ao vivo**, no topo da Forja, liga o projeto da pasta conectada e mostra ao lado da conversa:
- o Gyde descobre como ligar o projeto (React, Vue, Vite, Next, Nuxt, Astro, Angular, site de HTML, Python, Java, C#,
  Go, Rust) e mostra o **comando exato**; nada roda antes do seu clique;
- projetos web abrem dentro do Gyde, só no próprio computador (127.0.0.1) e numa porta livre; uma pasta de build
  pronta é servida com a raiz certa; programas de console mostram a saída ao vivo;
- erros vêm explicados em português, com o botão **Pedir à Forja para consertar**;
- o projeto **não recebe as chaves do Gyde**, e comandos perigosos são bloqueados;
- fechar o painel ou o Gyde encerra tudo o que o Ao vivo ligou; se o Gyde for fechado à força, o que sobrou é
  encerrado na próxima abertura.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/imagens/ao-vivo-escuro.jpg"><img src="docs/imagens/ao-vivo.jpg" alt="Painel Ao vivo mostrando a página do projeto ao lado da Forja" width="88%"></picture></p>

### Cidade do código
Na Forja, a aba **Cidade** mostra a pasta conectada como uma cidade em 3D: cada pasta é um bairro, cada arquivo um
prédio. Quanto maior o arquivo, mais alto o prédio; quanto mais ele mudou no git, mais quente a cor; os mais alterados
ganham um farol. Quando a Forja lê, edita, cria ou apaga um arquivo, o prédio acende na hora. Clique num prédio para ver
o arquivo. Prefere texto? O botão **Lista** mostra o mesmo em forma acessível.

**Pedir à Forja pela Cidade:** o cartão do prédio tem **Pedir à Forja** ("Analise o arquivo X e sugira melhorias") e
opções rápidas: explicar, simplificar, achar bugs e adicionar testes. Nos faróis aparece também **dividir em partes
menores**. O pedido é só escrito no campo da Forja; quem envia é você. A cidade continua reagindo enquanto a Forja trabalha.

**Dependências e saúde:** as ruas mostram quem importa quem (lido do código, sem rodar o projeto); ao escolher um
prédio, as ruas dele acendem e o cartão diz o que ele importa e quem usa ele. O painel **Saúde do projeto** conta
arquivos grandes, dependências em ciclo, código que ninguém importa, testes e os mais alterados.

Roda em placa de vídeo integrada (desenha direto na tela). Os extras, como o brilho (bloom), só ligam sozinhos em placa
dedicada e depois de uma checagem de segurança. O botão **Copiar diagnóstico** junta a placa de vídeo, as checagens e
os tempos de quadro, sem dados pessoais, para relatar um problema.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/imagens/cidade-forja.jpg"><img src="docs/imagens/cidade-forja-claro.jpg" alt="Cidade do código em 3D, com o cartão de um arquivo muito alterado e o botão Pedir à Forja" width="88%"></picture></p>

### Skills: o Gyde especialista no que você vai fazer
Em **Skills**, escreva o que você quer fazer na barra **Quero...** ("analisar uma planilha", "aprender a programar") e o
Gyde mostra o pacote certo (que instala de uma vez as skills que trabalham juntas) e as skills do assunto. Também dá para
navegar pelas categorias.

Cada skill tem passos, checklist, exemplo e erros comuns. Com a skill instalada, quando o pedido é do assunto (ou com o
comando, como `/regex`), o Gyde segue os passos dela e a resposta mostra **Usando a skill X**. Entram no máximo 2 por
mensagem e só as partes que cabem num limite pequeno, para não estourar o contexto dos modelos grátis. Sem nenhuma
instalada que sirva, a resposta sugere a do catálogo que ajudaria. Dá para criar as suas, importar e exportar `.md` e
publicar na loja de skills.

**Só fica no catálogo a skill que melhora o resultado.** Cada uma foi medida numa tarefa separada, com o resultado
conferido de verdade (o código roda com testes escondidos, a consulta SQL devolve o certo, a página passa no axe-core),
5 vezes com e 5 sem ela. Das 40 que dava para medir assim, 5 melhoraram e ficaram; as outras 35 saíram, quase todas
porque o modelo já acertava sem elas. As 16 que não têm como ser medidas por resultado (como o treino de entrevista)
continuam, marcadas "Sem teste de resultado". Números em [docs/avaliacao](docs/avaliacao/README.md).

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/imagens/skills-escuro.jpg"><img src="docs/imagens/skills.jpg" alt="Tela de Skills com a busca Quero analisar dados mostrando o pacote Analisar dados" width="88%"></picture></p>

### Agente Planejador
Quando o pedido é começar um projeto ("quero criar um app de receitas, por onde começo?"), o Gyde responde no papel de
**Planejador** e mostra isso na resposta: primeira versão, tecnologias, pastas, etapas e o primeiro passo. A escolha é por
regras, sem chamada a mais à IA. Outros seis agentes (depurador, testador, segurança, iniciante, documentação, design)
foram medidos por resultado, não melhoraram e saíram ([docs/avaliacao](docs/avaliacao/README.md)).

### Configurações
No menu lateral, **Configurações** reúne tudo em seções: **Geral** (tema automático, claro ou escuro; página inicial;
refazer o questionário; rever a abertura; restaurar padrões; **Diagnóstico**, que confere banco, pasta de dados,
espaço livre, se a IA responde de verdade, Python e git e diz o que fazer; copiar um relatório de erro), **Conectar IA** (as chaves
grátis), **IA e modelos** (geração de imagens, modo online, offline ou automático, como o Gyde deve responder, memória),
**Uso e limites**, **Privacidade e dados** (o que fica no PC, o que vai para a IA, cópia de segurança para baixar e
restaurar, apagar conversas e registros) e **Extensões** (tokens). Cada opção salva na hora.

Na primeira vez, a tela inicial mostra os **Primeiros passos** (conectar a IA, a pasta de um projeto e a primeira
pergunta), marcados conforme acontecem de verdade.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/imagens/primeiros-passos-escuro.jpg"><img src="docs/imagens/primeiros-passos.jpg" alt="Cartão Primeiros passos na tela inicial, com a conta e a IA prontas" width="88%"></picture></p>

### E mais
- **Questionário inicial:** o Gyde descobre o seu nível e objetivo e adapta as explicações e os exemplos.
- **Memória:** o Gyde lembra o que você pedir para ele lembrar (dá para ver e apagar).
- **Revisar projeto inteiro:** anexe uma pasta ou um `.zip` e peça a revisão.
- **Imagens e voz:** gera imagens (Cloudflare, ligado em Configurações > IA) e lê as respostas em voz alta com a voz do Windows.
- **App de desktop:** janela própria (Electron), uma instância só, seletor de pasta nativo, registro de diagnóstico e atualização pelo GitHub. Tema claro e escuro.
- **Abertura** de poucos segundos, desenhada na hora: uma luz percorre a trilha do logo e termina na tela de entrada.
  Aparece só na primeira vez, dá para pular e respeita a opção de movimento reduzido do sistema.

## Extensões

### VS Code
O Gyde dentro do editor: chat na barra lateral e, com o botão direito, **Explicar com o Gyde**,
**Revisar com o Gyde** e **Explicar o erro desta linha**. A resposta tem o botão **Inserir no editor**. No topo,
**Gyde 1** ou **Gyde 1 Pro**; embaixo de cada resposta, o modelo que respondeu. **Gyde: Pedir à Forja** (botão
direito num arquivo) deixa um pedido no app: ele aparece num cartão e só vira tarefa quando você abre a Forja e envia.
Veja [pacotes/extensao-vscode](pacotes/extensao-vscode/README.md).

<p align="center"><img src="docs/imagens/vscode.jpg" alt="Extensão do Gyde no VS Code" width="88%"></p>

### Chrome
Painel lateral que lê a página, a seleção ou um print, e um **modo agente**: você dá o comando e ele faz sozinho
na aba, com uma seta que clica e digita (e para antes de compras, exclusões e senhas).
Veja [pacotes/extensao-chrome](pacotes/extensao-chrome/LEIA-ME.md).

<p align="center"><img src="docs/imagens/chrome.jpg" alt="Gyde no Chrome explicando um trecho de código selecionado" width="88%"></p>

As duas usam o app do Gyde aberto e a IA conectada nele. Ao abrir, o painel já avisa se a IA do app não está
conectada ou se o app está numa versão mais antiga que a extensão. O token só serve para conversar e para deixar um
pedido para a Forja: com ele, as extensões não leem nem mudam as suas chaves, as configurações ou os seus dados, e não
rodam nada no seu projeto.

## Como funciona

```mermaid
flowchart LR
    V["Você"] --> N["App de desktop ou navegador<br/>(chat, Forja, Cidade, Ao vivo)"]
    VS["VS Code / Chrome"] --> G
    N --> G["Gyde<br/>(no seu computador)"]
    G --> P["Modelos grátis<br/>NVIDIA, Google, Groq, OpenRouter"]
    G -. opcional .-> O["Ollama<br/>(modelo no seu PC)"]
    G --> D[("Seus dados<br/>só no seu PC")]
```

No chat, você escolhe entre duas opções:
- **Gyde 1:** escolhe sozinho um modelo grátis para cada pedido e troca se um falhar.
- **Gyde 1 Pro:** um segundo modelo confere a resposta. Mais lento e usa mais da sua cota grátis.

Por trás, o Gyde lê cada pedido e escolhe o modelo que foi melhor naquele tipo de tarefa nas
[avaliações](docs/avaliacao/README.md), usando a lista de modelos ao vivo de cada provedor, e troca sozinho se ele
falhar ou estiver no limite. Quem responde é sempre o Gyde: mesmas instruções, mesma memória, mesma voz. Embaixo de
cada resposta aparece o **modelo que respondeu de verdade**. Como isso funciona e como adicionar modelos:
[docs/inteligencia.md](docs/inteligencia.md).

**Por dentro:** tudo em TypeScript estrito. O servidor é Node.js com Express e o SQLite que já vem no Node, com o
esquema do banco em migrações numeradas (cópia do banco antes de cada atualização). A interface é Svelte 5 com Vite.
Servidor e interface conferem cada resposta pelos mesmos contratos (Zod), então uma tela nunca recebe um formato que
não espera sem avisar. O app de desktop é Electron: sobe o servidor num processo separado e abre a interface.

## Avaliação da IA

A escolha dos modelos vem de chamadas reais, corrigidas automaticamente (código rodando contra testes, SQL num banco de
verdade, arquivos conferidos no disco), em 18 categorias. Em 22/12/2026, com 36 tarefas de texto feitas até duas vezes, o melhor
modelo no chat acertou 70 das 71 que respondeu. Em 09/11/2026, a Forja (NVIDIA + Groq) completou 7 de 8 cenários. Em 18/11/2026, o guia de estilo novo com a verificação do código
subiu a nota das respostas de 97% para 99% (+3 pontos, intervalo de 90% de +1 a +4, 80 respostas de cada lado); o
código das respostas rodou em 98% contra 87%. Resumo
e dados brutos em [docs/avaliacao](docs/avaliacao/README.md). Amostras pequenas: servem para comparar, não como
garantia, e não há comparação com outros produtos.

## Conectar a IA

Em **Configurações > Conectar IA**, cole uma chave grátis da **NVIDIA** ou do **Google** (uma basta). O Gyde testa a
chave na hora, com uma chamada de verdade, antes de salvar, e ela nunca volta para a tela. O passo a passo para criar a
chave está no [COMO-INSTALAR.md](COMO-INSTALAR.md#4-conectar-a-ia-2-minutos).

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/imagens/conectar-ia-escuro.jpg"><img src="docs/imagens/conectar-ia.jpg" alt="Tela Conectar IA com os cartões da NVIDIA e do Google" width="88%"></picture></p>

- A chave precisa ser criada por alguém com **18 anos ou mais** (regra dessas empresas).
- No plano grátis do Google, o que você envia pode ser usado para melhorar os produtos dele: não mande dados pessoais.
- O teste grátis da NVIDIA pode mudar as regras e os limites.
- **Groq** é opcional: deixa o chat mais rápido, serve de reserva e é quem faz a pesquisa na internet.
- **OpenRouter** é opcional: mais uma reserva. O Gyde usa só os modelos grátis dele (50 pedidos por dia sem comprar
  créditos, conferido em 21/12/2026).
- Quem já usa o **[FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi)** continua podendo usar, em **Conectar IA > Avançado**.

**Limites:** cada serviço grátis tem o próprio limite e pode mudar sem aviso. Quando um modelo chega ao limite, o Gyde
troca de modelo sozinho. Em **Configurações > Uso e limites** aparecem os seus pedidos, as chamadas aos provedores e os
tokens (só quando o provedor informa, nunca estimados). O Gyde não tem planos, assinatura nem cobrança.

## IA offline (sem internet)

O Gyde pode usar um modelo que roda no seu computador pelo [Ollama](https://ollama.com), sem mandar nada para fora.

1. Instale o Ollama e baixe um modelo pequeno (o download é seu, de uns 2 GB): `ollama pull qwen2.5:3b`
2. Em **Configurações > IA e modelos**, escolha **Só offline**, ou deixe em **Automático** (usa o offline se os modelos online falharem).

| Funciona sem internet | Funciona offline depois de instalar o Ollama e baixar um modelo | Precisa de internet |
|---|---|---|
| App, contas, histórico, rodar código e passo a passo, skills, memória salva | Chat, Forja e títulos de conversa (com o modelo local) | Modelos online (NVIDIA, Google, Groq, OpenRouter), pesquisa, gerar imagens (Cloudflare), extensão do Chrome no modo agente |

Modelos locais pequenos são bem mais simples e lentos que os online, principalmente em tarefas grandes de programação.
Num computador com 8 GB de RAM e sem placa de vídeo, use modelos de até 3 bilhões de parâmetros.

## Instalar

**Siga o [COMO-INSTALAR.md](COMO-INSTALAR.md)**: o passo a passo completo, com as telas, feito para quem nunca
instalou nada parecido.

Resumo:

1. Na página **[Releases](https://github.com/gustavomdeschamps/Gyde/releases/latest)**, baixe o **`Gyde-Setup-<versão>.exe`**.
2. Abra e siga as telas: **Apenas para mim** → **Próximo** → **Instalar** → **Concluir**. Não precisa ser
   administrador, nem instalar Node.js ou outra coisa antes.
3. O Gyde abre numa janela própria. Crie a conta (fica só no seu computador) e responda o questionário.
4. Em **Configurações > Conectar IA**, cole uma chave grátis da NVIDIA ou do Google.

O instalador não tem assinatura digital paga, então o Windows pode mostrar o aviso do SmartScreen (**Mais
informações** > **Executar assim mesmo**, se você baixou daqui). Os dados e o `.env` ficam em `%APPDATA%\Gyde`;
atualizar mantém tudo, e desinstalar pergunta antes de apagar os seus dados.

> Cada pessoa tem o próprio Gyde: a conta e as conversas ficam no computador de quem instalou, e cada um usa as
> próprias chaves grátis de IA.

## Configuração (.env)

As chaves são coladas em **Configurações > Conectar IA**. Se quiser editar à mão, o `.env` fica em
`%APPDATA%\Gyde` no app de desktop (ou na pasta principal, rodando pelo código) e **nunca vai para o GitHub**. Exemplo (sem chaves de verdade):

```ini
# modelos online: uma chave já basta. A segunda da mesma empresa, separada por vírgula, fica de reserva
NVIDIA_API_KEY=cole-aqui-a-chave-da-nvidia
GEMINI_API_KEY=cole-aqui-a-chave-do-google
GROQ_API_KEY=                  # opcional: mais rápido e reserva

# opcionais
FREELLMAPI_URL=                # Avançado: quem já usa o FreeLLMAPI
FREELLMAPI_KEY=
PORT=3210                      # porta do Gyde
GYDE_MODO_IA=auto              # auto | online | offline
OLLAMA_URL=http://127.0.0.1:11434
OLLAMA_MODELO=qwen2.5:3b
CLOUDFLARE_ACCOUNT_ID=         # gerar imagens (Configurações > IA e modelos)
CLOUDFLARE_API_TOKEN=
```

Pelo código (para quem desenvolve): `npm install`, `npm run build` e `npm start` (Node.js 22.18 ou mais novo).
`npm run desktop` abre o app de desktop a partir do código e `npm run dist:win` gera o instalador em `dist-desktop/`.

### Atualizar o Gyde

O app procura versões novas no GitHub ao abrir e **pergunta** antes de baixar; também dá para instalar o instalador
novo por cima. Contas, conversas e chaves não são tocadas. Quando uma versão nova muda o banco, o Gyde guarda uma
cópia dele antes em `copias-banco` (as 5 mais recentes). Com o Gyde aberto, uma cópia automática por dia vai para a
mesma pasta (também só as 5 mais recentes; sem as imagens). Conversas apagadas continuam nessas cópias até elas darem
lugar a outras. Pelo código: `git pull`, `npm install`, `npm run build` e
reinicie o servidor (se ele continuar aberto, a tela avisa que está rodando a versão anterior).

## Testes

```bash
npm test          # tipos, ESLint e testes automáticos
npm run build
npm run e2e       # testes de navegador
```

`npm test` confere os tipos (servidor, desktop e interface, com `tsc` e `svelte-check`) e roda os testes automáticos de
`pacotes/servidor/testes` e `pacotes/interface/testes`, sem internet e sem gastar cota:
- **inteligência multimodelo:** classificação dos pedidos, escolha por medições, as quatro estratégias com chamadas contadas, troca de modelo, contexto e filtro da resposta (com um provedor falso local);
- **segurança:** caminhos fora da pasta, arquivos de senha, classificação de comandos, remoção de segredos;
- **uso:** pedidos x chamadas, tokens só quando informados, cancelados e limite por minuto (com um provedor falso local);
- **contratos:** as regras dos formatos de resposta e o modo estrito do servidor;
- **migrações:** banco novo, banco antigo com dados, versão mais nova recusada, migração com falha desfeita, cópia;
- **troca de senha do app de desktop:** só com o segredo do app e só no modo pessoal (sobe um servidor temporário);
- **Forja:** o estado das tarefas na tela (eventos, duração, pendências);
- **Ao vivo e Cidade:** como cada tipo de projeto é ligado, comandos bloqueados, processos encerrados, o mapa da pasta e a planta da cidade;
- **extensões:** o que o token pode e não pode fazer, Gyde 1 / Gyde 1 Pro e o aviso de IA não conectada;
- **cópia de segurança, limite de logins e a lógica da interface** (eventos da resposta, valores do Python, cliente da API).

`npm run e2e` roda as suítes de `testes-e2e` num Chrome ou Edge sem janela, cada uma com um servidor próprio e um
provedor de IA falso (sem chave e sem cota): chat, Forja, Cidade, Ao vivo, Conectar IA, Skills, entrada, modo
público, cópia de segurança, imagens, relatório de erro, app de desktop e uma auditoria de acessibilidade (WCAG 2.1 AA, temas claro e
escuro, e celular). O CI do GitHub roda tudo isso em Windows, Linux e macOS.

`npm run extensoes` gera o `.vsix` do VS Code e o `.zip` da Chrome Web Store.

## Limitações conhecidas

- Os modelos grátis variam: às vezes um modelo recusa uma tarefa sozinho ou pergunta em vez de agir. O Gyde troca
  de modelo quando a resposta vem vazia ou inválida, mas não dá para garantir o mesmo comportamento sempre.
- O modelo local (Ollama) é bem mais simples e lento que os online, principalmente na Forja.
- O **Desfazer** da Forja guarda as 10 últimas tarefas de cada conversa e não copia arquivos maiores que 2 MB.
- O **Ao vivo** precisa que o programa do projeto (Node.js, Python, Java...) esteja instalado no computador; ele não
  instala linguagens sozinho. Conferido com projetos de verdade (`ferramentas/conferir-ao-vivo.mjs`): site de HTML,
  Vite, Next.js 15 e programa Python de console. Vite e Next.js precisam de internet para o `npm install`.
- **"Código conferido"** quer dizer que o Gyde rodou o JavaScript da resposta, isolado, e não deu erro. Não quer dizer
  que o código faz o que você precisa. Código que usa arquivos, rede, teclado, a página ou módulos não é rodado, e
  **Python não é conferido sozinho** (não há como isolar o Python o bastante; o botão Executar continua, porque ali quem
  decide rodar é você).
- A **conferência de site** da Forja (contraste, `lang`, `alt`, viewport) lê o HTML e o CSS sem abrir um navegador: pega
  os casos comuns, mas não substitui abrir a página.
- As **ruas de dependência** da Cidade vêm das importações escritas no código. Arquivos carregados de outro jeito
  (workers, páginas de extensão, caminhos montados em texto) aparecem em "ninguém importa".
- O desempenho da Cidade foi medido com WebGL por software; **não foi medido numa Intel UHD 620 de verdade**. A
  atualização automática foi testada no Windows 11, não no Windows 10.
- A **Cidade** mostra até 1500 arquivos por projeto. Em placa de vídeo muito antiga ela pode ficar lenta: a **Lista**
  mostra o mesmo em texto.
- Do **Word** e do **PowerPoint** o Gyde lê o texto e as tabelas, mas não cabeçalhos, anotações do apresentador, gráficos nem
  imagens. A Forja não recebe esses arquivos.
- As **imagens criadas** continuam na pasta de dados depois que a conversa é apagada.
- Os modelos grátis variam de um dia para o outro. A ordem dos modelos foi escolhida por uma avaliação pequena
  (veja "Avaliação da IA"), que serve para comparar, não como garantia.
- A Forja só funciona no modo pessoal (rodando no seu PC), e só roda comandos no Windows: a proteção contra comandos
  perigosos foi feita para o cmd. No Mac e no Linux ela lê e edita os arquivos e diz qual comando rodar.
- O instalador do app de desktop não tem assinatura digital (custa dinheiro), então o Windows mostra o aviso do SmartScreen.
- O envio de e-mail (`configurar-email.bat`, só para o modo público) grava no `.env` da pasta do código, não no app de desktop.
- A moderação depende das instruções do Gyde e do provedor; não há um filtro de conteúdo separado.
- Imagens geradas ficam acessíveis para qualquer conta logada no mesmo Gyde que tenha o link (os nomes são aleatórios).

## Contribuir

Ideias e correções são bem-vindas: veja o [CONTRIBUTING.md](CONTRIBUTING.md) (como rodar, testar e as regras do
projeto). Achou uma falha de segurança? Siga o [SECURITY.md](SECURITY.md). O que mudou em cada versão está no
[CHANGELOG.md](CHANGELOG.md).

## Perguntas frequentes

**É grátis mesmo?**
Sim. O Gyde é grátis e usa os planos grátis dos serviços de IA (NVIDIA, Google e, se quiser, Groq e OpenRouter), com chaves que
você mesmo cria.

**Precisa de internet?**
Para os modelos online, sim. Sem internet, dá para usar um modelo local pelo Ollama (veja "IA offline").

**Meus dados vão para algum lugar?**
Sua conta e suas conversas ficam na pasta `data` do seu computador (no app de desktop, em `%APPDATA%\Gyde`).
As mensagens vão só para o serviço de IA que responde. Numa pesquisa, a pergunta vai para o Groq ou para a Wikipédia.

**E quando o limite grátis acabar?**
O Gyde troca de modelo sozinho quando um chega ao limite. Ter duas chaves (por exemplo NVIDIA e Groq) ajuda. Se
todos estiverem no limite, espere um pouco ou use o modelo local pelo Ollama (veja "IA offline").

**Como sei se o código da resposta está certo?**
Embaixo da resposta, a linha **Código conferido** diz se o Gyde rodou o código e se deu erro (e se precisou corrigir).
Ela prova que roda, não que faz o que você quer: teste com os seus dados. Na Forja, a linha **Verificado** diz se um
teste, build ou lint passou depois da última mudança.

**Algo não funciona. O que eu faço?**
Abra **Configurações > Geral > Rodar diagnóstico**: ele confere o banco, a pasta de dados, o espaço livre, se a IA
responde, o Python e o git, e diz o que fazer. Se não resolver, **Copiar relatório** junta o que ajuda a investigar
(sem conversas nem chaves) para colar numa [issue](https://github.com/gustavomdeschamps/Gyde/issues).

**Como atualizo?**
Quando sai versão nova, o app pergunta se quer baixar; ela é instalada ao fechar o Gyde. Ou baixe o instalador novo na
página de [Releases](https://github.com/gustavomdeschamps/Gyde/releases/latest) e instale por cima. As conversas e o
progresso continuam.

**Funciona no Mac ou no Linux?**
Foi feito no Windows. Os testes automáticos rodam também em Linux e macOS no CI do GitHub, e o app de desktop tem
instaladores configurados para os dois (`npm run dist:mac`, `npm run dist:linux`), ainda sem teste à mão. A Forja
rodando comandos é só do Windows.

## Estrutura do projeto

| Pasta ou arquivo | Para que serve |
|---|---|
| `COMO-INSTALAR.md` | Passo a passo de instalação |
| `ferramentas/` | Para quem cuida do projeto: e-mail (modo público), trocar senha pelo código, extensão do VS Code, avaliações da IA e imagem do instalador |
| `pacotes/servidor/` | Servidor: `server.ts` monta os módulos: chat (`chat.ts`), Forja (`codigo-agente.ts`), Ao vivo (`ao-vivo.ts`), Cidade (`cidade.ts`), inteligência multimodelo (`ia/`), configurações locais e cópia de segurança (`configuracao.ts`, `copia.ts`), perfil (`perfil.ts`), banco e migrações (`banco.ts`, `migracoes.ts`), provedores online/offline (`provedores.ts`), uso (`uso.ts`), proteções (`seguranca.ts`), skills (`skills-catalogo/`) e testes (`testes/`) |
| `pacotes/interface/` | Interface em Svelte 5 + Vite: chat, Forja (com a Cidade em Three.js e o Ao vivo), Skills, Configurações e entrada (`src/`) |
| `pacotes/compartilhado/` | Contratos (Zod) usados pelo servidor e pela interface |
| `pacotes/desktop/` | App de desktop (Electron). O instalador é gerado com `npm run dist:win` |
| `pacotes/extensao-vscode/`, `pacotes/extensao-chrome/` | Extensões para o VS Code e o Chrome |
| `testes-e2e/` | Testes de navegador (`npm run e2e`) e o teste do instalador (`npm run teste:instalacao`) |
| `docs/` | A página do Gyde (`index.html`), as imagens desta página e as avaliações da IA (`docs/avaliacao/`) e como a inteligência funciona (`docs/inteligencia.md`) |

Arquivos criados no seu computador e que **nunca** vão para o GitHub: `.env` (suas chaves) e `data/` (contas e conversas).

Esqueceu a senha? No app de desktop, use **Esqueci minha senha** na entrada; pelo código, rode `ferramentas\redefinir-senha.bat`.

O Gyde foi feito para rodar no seu próprio computador: o servidor só aceita conexões do próprio PC (127.0.0.1).

## Sobre

**Gyde** (Gustavo + Yasmin + Deschamps, e soa como *guide*, "guia") foi criado por
**Gustavo Moreira Deschamps**, estudante de Desenvolvimento de Sistemas na Escola SESI SENAI Blumenau.

Achou um problema ou tem uma ideia? Abra uma [issue](https://github.com/gustavomdeschamps/Gyde/issues).

Licença [MIT](LICENSE): use, estude, modifique e compartilhe, mantendo os créditos.
