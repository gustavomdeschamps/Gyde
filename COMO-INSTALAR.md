# Como instalar o Gyde

Este guia é para quem nunca instalou nada parecido. São uns 10 minutos, tudo grátis, e você não precisa ser
administrador do computador nem saber usar o terminal.

**Do que você precisa:** um computador com **Windows 10 ou 11** e internet.

---

## 1. Baixar o instalador

1. Abra a página **[Releases do Gyde](https://github.com/gustavomdeschamps/Gyde/releases/latest)**.
2. Na parte **Assets** (no fim da versão mais nova), clique em **`Gyde-Setup-2.13.0.exe`** (o número pode ser maior,
   se houver uma versão mais nova). O download começa.

## 2. Instalar

1. Abra o arquivo baixado (na pasta **Downloads** ou na barra de downloads do navegador).
2. **Se aparecer a tela azul "O Windows protegeu o computador"** (é o SmartScreen):
   - isso acontece porque o instalador não tem uma assinatura digital paga, não porque ele tem vírus;
   - clique em **Mais informações** e depois em **Executar assim mesmo**;
   - só faça isso se você baixou o arquivo da página oficial do Gyde no GitHub (o link do passo 1).
3. No instalador, escolha **Apenas para mim** e clique em **Próximo**, depois em **Instalar** e, no fim, em
   **Concluir**. Não precisa instalar Node.js nem outra coisa antes.

O Gyde abre numa janela própria. Para abrir de novo depois, procure **Gyde** no menu Iniciar.

## 3. Criar a sua conta

1. Na primeira tela, clique para criar uma conta e preencha nome, e-mail e senha.
   **A conta fica só no seu computador**: nada é enviado para um site do Gyde.
2. Responda o questionário rápido (seu nível e o que quer aprender). Ele adapta as explicações. Dá para refazer depois
   em **Configurações > Geral**.
3. Na tela inicial aparece o cartão **Primeiros passos**: conectar a IA, conectar a pasta de um projeto e fazer a
   primeira pergunta. Cada passo é marcado sozinho quando acontece de verdade; o **X** esconde o cartão.

![Primeiros passos na tela inicial do Gyde](docs/imagens/primeiros-passos.jpg)

## 4. Conectar a IA (2 minutos)

O Gyde usa inteligência artificial grátis de outras empresas. Para isso, ele precisa de uma **chave**: um código que a
empresa dá de graça, parecido com uma senha, só que para programas. **Uma chave já basta.**

> **Atenção:** a chave precisa ser criada por alguém com **18 anos ou mais**, como um responsável ou professor. É o que
> as regras dessas empresas exigem.

1. Clique em **Conectar IA** no aviso do topo (ou abra **Configurações > Conectar IA**).
2. Escolha **uma** das duas:
   - **NVIDIA:** abra [build.nvidia.com/settings/api-keys](https://build.nvidia.com/settings/api-keys), entre na sua
     conta (ou crie uma, é grátis) e crie uma chave. Ela começa com `nvapi-`. É um teste grátis da NVIDIA: as regras e
     os limites podem mudar.
   - **Google:** abra [aistudio.google.com/apikey](https://aistudio.google.com/apikey), entre com a sua conta Google e
     crie uma chave. Ela começa com `AQ.` (as mais antigas, com `AIza`) e pode levar um minuto para começar a valer. No
     plano grátis, o Google pode usar o que você envia para melhorar os produtos dele: não mande dados pessoais nem
     confidenciais.
3. Copie a chave, cole no cartão da empresa que você escolheu e clique em **Testar chave**.
4. Apareceu **Conectado**? Pronto. Por segurança, a chave não aparece mais na tela depois de salva.

![Tela Conectar IA com os cartões da NVIDIA e do Google](docs/imagens/conectar-ia.jpg)

![Cartão da NVIDIA mostrando Conectado depois de testar a chave](docs/imagens/conectar-ia-conectado.jpg)

**Quer mais limite?** Cada empresa conectada soma o limite grátis dela, e o Gyde troca sozinho quando uma chega ao fim:
- **Groq** ([console.groq.com/keys](https://console.groq.com/keys)): respostas rápidas e a **pesquisa na internet**. Sem ele,
  o botão **Pesquisar** usa só a Wikipédia.
- **OpenRouter** ([openrouter.ai/settings/keys](https://openrouter.ai/settings/keys)): mais uma reserva, com 50 pedidos grátis
  por dia (conferido em 21/12/2026).

Uma chave por empresa basta. Se tiver mais de uma, cole em **Chave de reserva**: ela só entra se a empresa recusar a
primeira, e não aumenta o limite grátis. Já usa o **FreeLLMAPI**? Ele continua em **Conectar IA > Avançado**.

## 5. A primeira conversa

Escreva uma dúvida ou cole um erro, por exemplo um código Python que não funciona. O Gyde mostra onde está o erro,
explica o porquê e só depois corrige. No topo, **Gyde 1** escolhe o modelo certo para cada pedido; o **Gyde 1 Pro** pede
para um segundo modelo conferir a resposta (mais lento). Em **Pesquisar**, ele lê páginas da internet e mostra, frase por
frase, o que a fonte confirma. Embaixo de cada resposta aparece o modelo que respondeu.

![Chat do Gyde explicando um erro de Python](docs/imagens/chat.jpg)

## 6. A Forja no seu projeto

A **Forja** é o agente de código do Gyde: ela abre a pasta de um projeto e trabalha nos arquivos de verdade.

1. No menu da esquerda, clique em **Forja** e em **Conectar pasta do projeto**. Escolha a pasta.
2. Peça uma tarefa, como "os testes estão falhando, ache o erro e corrija".
3. A Forja mostra cada passo e, no fim, os arquivos alterados e os comandos que rodou. Antes de apagar arquivos ou
   instalar pacotes, ela pergunta. O botão **Desfazer** volta tudo.

![Forja corrigindo um erro e rodando os testes](docs/imagens/forja.jpg)

## 7. A Cidade e o Ao vivo

- **Cidade:** na Forja, a aba **Cidade** mostra o projeto como uma cidade em 3D (cada pasta é um bairro, cada arquivo
  um prédio). Quando a Forja mexe num arquivo, o prédio acende. Prefere texto? Clique em **Lista**.
- **Pedir à Forja pela Cidade:** clique num prédio. O cartão do arquivo tem **Pedir à Forja** e opções rápidas
  (explicar, simplificar, achar bugs, adicionar testes; nos arquivos que mais mudam, também dividir em partes menores).
  O pedido aparece escrito no campo da Forja e só vai quando você clicar em **Enviar**.
- **Ao vivo:** o botão **Ao vivo**, no topo da Forja, liga o seu projeto e mostra ao lado da conversa. O Gyde mostra o
  comando exato e só liga depois do seu clique (**Permitir e iniciar**, ou **Abrir o site** num site pronto). Fechar o
  painel para o projeto.

![Ao vivo pedindo permissão antes de ligar o projeto](docs/imagens/ao-vivo-permitir.jpg)

![Cartão de um arquivo na Cidade, com Pedir à Forja e as opções rápidas](docs/imagens/cidade-forja.jpg)

## 8. Skills para o que você vai fazer (opcional)

1. No menu da esquerda, clique em **Skills**.
2. Na barra **Quero...**, escreva o que vai fazer (por exemplo, "analisar dados") e clique em **Instalar** no pacote que
   aparecer, ou instale skills uma a uma.
3. Pronto: quando você pedir algo desse assunto no chat, a resposta mostra **Usando a skill X**.

![Tela de Skills com a busca Quero analisar dados mostrando o pacote Analisar dados](docs/imagens/skills.jpg)

## 9. Extensões (opcional)

O Gyde também funciona dentro do **VS Code** e do **Chrome**. As duas usam o app do Gyde aberto e a IA que você
conectou nele.

1. No app, abra **Configurações > Extensões > Gerar token** e copie o token.
2. **VS Code:** instale a extensão **Gyde** (procure "Gyde" na aba Extensões do VS Code, ou instale o arquivo
   `gyde.vsix` da página Releases em **Extensões > … > Instalar do VSIX**). Clique no ícone do Gyde na barra da
   esquerda e em **Colar token**.
3. **Chrome:** siga o [guia da extensão do Chrome](pacotes/extensao-chrome/LEIA-ME.md) e cole o token no painel.

No VS Code, o botão direito num arquivo tem **Gyde: Pedir à Forja**: você escolhe o pedido, e ele aparece no app do
Gyde num cartão. **Abrir na Forja** abre a Forja daquela pasta com o pedido escrito; quem envia é você, no app.

O token só serve para conversar e para deixar um pedido para a Forja: com ele, as extensões não leem nem mudam as suas
chaves, as configurações ou os seus dados, e não rodam nada no seu projeto.

---

## Se algo der errado

Antes de tudo, abra **Configurações > Geral > Rodar diagnóstico**. Ele confere o banco, a pasta de dados, o espaço
livre, se a IA responde de verdade, o Python e o git, e diz o que fazer em cada item.

![Diagnóstico com todos os itens certos](docs/imagens/diagnostico.jpg)

| O que aparece | O que fazer |
|---|---|
| "O Windows protegeu o computador" | Clique em **Mais informações** e em **Executar assim mesmo** (passo 2). |
| "A IA ainda não está conectada" | Faça o passo 4: **Configurações > Conectar IA** e cole uma chave grátis. |
| "A NVIDIA (ou o Google) recusou essa chave" | Copie a chave de novo, inteira, sem espaço no começo nem no fim. Se continuar, crie uma chave nova no site. |
| "A NVIDIA recusou a chave", numa conversa | A chave salva deixou de valer (foi apagada ou venceu). Em **Configurações > Conectar IA**, crie uma nova e cole. |
| Respostas lentas ou "limite" | Os serviços grátis têm limite por minuto. Espere um pouco ou conecte uma segunda chave (por exemplo o Groq). O Gyde troca de modelo sozinho quando um está no limite. |
| A extensão diz "Não consegui falar com o Gyde" | Abra o app do Gyde e tente de novo. |
| A extensão diz "Token inválido" | Gere outro token em **Configurações > Extensões** e cole de novo. |
| A extensão diz que o app do Gyde está desatualizado | Baixe o instalador novo na página Releases e instale por cima (passo 1 e 2). Suas conversas continuam. |
| O Ao vivo diz que falta Node.js, Python ou outro programa | Instale o programa indicado na mensagem e tente de novo. Se o erro for no código do projeto, use **Pedir à Forja para consertar**. |
| A Cidade 3D não mostra os prédios | O Gyde tenta sozinho um modo mais simples. Se continuar, use **Lista** e clique em **Copiar diagnóstico** para relatar o problema numa [issue](https://github.com/gustavomdeschamps/Gyde/issues). |
| Esqueci a senha | Na tela de entrada, use **Esqueci minha senha**. |

**Onde ficam os seus dados:** em `%APPDATA%\Gyde` (conta, conversas, chaves e configurações). Atualizar o Gyde
(instalar a versão nova por cima, ou aceitar a atualização que o app oferece quando sai versão nova) mantém tudo. Desinstalar pergunta antes de apagar os seus dados.

**Sem internet:** o Gyde pode usar um modelo que roda no seu computador pelo [Ollama](https://ollama.com). Veja a parte
"IA offline" no [README](README.md#ia-offline-sem-internet).
