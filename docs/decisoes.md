# Decisões da sessão longa

Cada decisão importante, com o motivo. As mais recentes ficam no fim.

1. **A 2.4.2 não existia em lugar nenhum** (nem branch, nem worktree, nem stash; as branches `estrutura-nova` e
   `evolucao` são antigas e já estão na principal). Os quatro itens previstos para ela (validação dos argumentos da
   Forja, quebra de laço, honestidade das afirmações, fluxo de redesenhar site) entram na Fase 2, que é sobre a Forja.
2. **A verificação do código roda depois que a resposta chega inteira, não antes de mostrar.** Segurar a resposta até
   conferir acabaria com o texto chegando aos poucos, que é parte da sensação de qualidade. Quando a verificação muda a
   resposta (correção ou acabamento), a tela troca o texto pela versão final e só ela é salva.
3. **O que roda na verificação:** JavaScript num processo Node com o modelo de permissões ligado (sem disco, sem
   processos); Python só se houver Python no computador e só código sem módulos que mexem no sistema, sem arquivo,
   teclado ou código dinâmico (o Python não tem caixa de areia). Blocos apresentados como "o código com erro" não
   rodam, porque o tutor mostra o erro de propósito. Tempo limite de 4 s por bloco.
4. **"Antes de mostrar" no guia virou "nunca diga que rodou":** o modelo não roda nada; quem roda é o Gyde, e é ele que
   escreve a linha "Código conferido".
5. **O guia de estilo novo fica.** Medição de 18/11/2026 (`ferramentas/avaliar-estilo.mjs`, 40 pedidos separados, 2
   execuções de cada, mesmos modelos dos dois lados, n = 80 por lado): nota 99% contra 97%, diferença +3 pontos,
   intervalo de 90% de +1 a +4. O ganho vem quase todo do código: "o código roda" 98% contra 87% (n = 45 respostas
   com código), com 8 respostas corrigidas pela verificação. "Começa pela resposta" e "sem fórmula de abertura ou
   fecho" ficaram em 100% nos dois lados, ou seja, a medição não mostra diferença nesses dois pontos. Tamanho
   proporcional 99% contra 95%; mediana de palavras 42 contra 50; tempo mediano 4,5 s contra 4,3 s.
   Ressalva: o critério "código roda" também conta como falha um bloco que mostra um erro de propósito sem avisar no
   texto antes; isso pesa um pouco contra a versão antiga.
6. **Votos ficam só no banco local.** Polegar e "Comparar respostas" não saem do computador; quem quiser usar os votos
   para ajustar o guia roda `node ferramentas/resumir-votos.mjs`, que só lê o banco. Ainda não há votos reais, então o
   guia não foi ajustado por votos nesta versão (seria inventar).
7. **Título e resumo da conversa usam os modelos da resposta como reserva.** Ao refazer as capturas, os títulos não
   apareciam: os modelos utilitários (`CADEIAS.util`) só existem no FreeLLMAPI, e quem usa só as chaves diretas
   (NVIDIA, Groq) ficava sempre com "Nova conversa" e sem resumo das conversas longas. Agora, se os utilitários
   falham, vão os mesmos modelos que responderam. Conferido com 3 pedidos reais: "Filtrar números pares em
   JavaScript", "IndexError em listas Python", "Centralizar div com CSS".
8. **"Código conferido" não diz mais do que rodar provou.** Se o código só define uma função, sem nenhum uso
   (`console.log`, `print`, `assert`), rodar só mostra que não há erro de sintaxe; a linha passa a dizer isso.
9. **Instabilidade do teste da Loja de skills no Windows do CI.** Na execução do push da 2.5.0, o clique em "Ver e
   instalar" não abriu o diálogo em 8 s (só no Windows; a execução do PR do mesmo commit passou nos 3 sistemas). O log
   não mostra a causa; a hipótese é o clique cair durante o redesenho da lista. O teste agora repete o clique até o
   diálogo abrir (até 15 s) e continua conferindo o conteúdo. A causa exata fica em aberto para a Fase 3.
10. **Fase 2: o plano continua opcional.** A medição da 2.4.x mostrou que o plano antes de tarefas grandes não melhorou o
    resultado e dobrou as rodadas. Em vez de ligar o plano para todos, a Fase 2 investe no que o Gyde pode conferir
    sozinho: argumentos das ferramentas, laço, verificação depois da última mudança e afirmações sem base.
11. **"Verificado" vem do que rodou, não do texto do modelo.** A linha embaixo da resposta da Forja diz "Verificado"
    só quando um comando rodou sem erro depois da última mudança de arquivo; "Verificação falhou" quando o último deu
    erro; "Não verificado" quando nada rodou. Se a resposta afirma que os testes passaram sem isso, aparece um aviso
    "Conferido pelo Gyde". A Forja pede uma vez para corrigir antes de terminar com o teste falhando.
12. **Laço:** a mesma ação (mesma ferramenta e mesmos argumentos) que falha de novo recebe um aviso para mudar de
    caminho; 3 rodadas seguidas só com repetições presas encerram a tarefa com a explicação, em vez de gastar as 30
    rodadas e a cota grátis.
13. **GYDE.md entra abaixo das regras de segurança** e passa pelo filtro de segredos. É texto do projeto: pode orientar
    estilo e comandos, mas não libera nada que as regras do Gyde bloqueiam.
14. **Cenário "redesenhar site" medido por programa:** build, axe-core sem violação séria ou crítica, caber em 375 px
    (com a meta viewport; sem ela o celular desenha com 980 px e o critério passava sem mérito, corrigido antes de
    medir) e mudança além da paleta. Conferido com o site original (falha em 3) e com um redesenho feito à mão (passa
    em todos) antes de medir a Forja.
15. **Medição da Fase 2 (18/11/2026, NVIDIA + Groq, `ferramentas/avaliar-forja.mjs`).** Fase 2 sem a conferência de
    site contra a 2.5.0, 3 execuções por cenário: pequenos 12/12 nos dois, difíceis 12/12 nos dois (já no teto: a
    medição não consegue mostrar ganho neles), site 1/3 contra 0/3. Tempo mediano 28 s contra 40 s. As mudanças de
    honestidade (verificação, avisos, laço, argumentos) quase não aparecem nesses cenários porque os modelos já
    terminavam bem; elas são conferidas pelos testes com o provedor falso, que forçam cada situação.
16. **A conferência de site fica, marcada como tendência.** Primeira rodada: não melhorou (2 falhas e um estouro de
    tempo); a causa foi o verificador ler as cores do tema escuro e ignorar degradês. Corrigido com casos de teste
    tirados da falha real. Segunda rodada, mesmo período, n = 6 de cada lado: 5/6 com a conferência contra 4/6 sem,
    +17 pontos, intervalo de 90% de -17 a +50 (incerto). Somando as rodadas anteriores sem a conferência (mesmo
    código, outros horários): 5/6 contra 7/15, +37 [+3, +67]. Tempo mediano 115 s contra 249 s. Fica porque não
    piorou nada medido, só entra em pedido visual e só nos arquivos que a tarefa mudou; a ressalva é que a conferência
    foi ajustada olhando uma falha do próprio cenário medido.
17. **O limpar-antigos.ps1 apagou as cópias de trabalho do git em %TEMP%** (gyde-fase3 e as de medição) ao limpar
    os temporários gyde-*. Nada se perdeu: todos os commits já estavam no repositório. O script agora pula qualquer
    pasta gyde-* que tenha um .git dentro.
18. **Fase 4: primeiros passos marcados pelo estado real.** O cartão na tela inicial marca "Conectar a IA" pela chave
    conectada, "pasta" pela conversa da Forja e "primeira pergunta" pela primeira conversa, não por clique. Um defeito
    apareceu no teste antes de sair: o cartão consultava a Forja também na tela de login, a resposta 401 fazia o app
    recarregar a página e isso virava um ciclo. Corrigido (essa consulta não recarrega a página e o cartão confere de
    novo depois do login); o teste de navegador passou duas vezes seguidas depois disso.
19. **Diagnóstico com um pedido real à IA.** "IA conectada" só fica certo se a IA responder de fato a um pedido mínimo
    ("Responda só com a palavra: ok", até 8 tokens), pelos mesmos modelos do chat. Gasta uma fração mínima da cota, e só
    quando a pessoa clica em "Rodar diagnóstico".
20. **Atualização automática testada de verdade.** O app aceita um endereço de atualização de teste só se for
    127.0.0.1/localhost (`GYDE_TESTE_ATUALIZACAO_URL`); nesse modo baixa e instala sem perguntar. O teste de instalação
    instala a 1.9.9 (gerada do código atual), abre, e a 1.9.9 acha a versão atual num servidor local, baixa e instala
    sozinha; os dados continuam. Passou neste computador (Windows 11). Também descobriu que, com uma versão nova
    publicada no GitHub, a pergunta "Baixar agora?" segurava o fechamento da janela durante o teste: os outros passos
    agora apontam a busca para uma porta local fechada.
21. **O teste de instalação guarda e devolve os atalhos de um Gyde já instalado.** Neste computador há um Gyde 2.4.1
    instalado de verdade; o teste instala e desinstala com o mesmo nome, o que sobrescreveria e apagaria os atalhos do
    menu Iniciar e da área de trabalho. Conferido depois: os atalhos apontam de novo para o Gyde instalado.
22. **Fase 5: ruas de dependência e saúde do projeto lidas do texto, sem rodar o projeto.** JS/TS, Python, CSS, HTML e
    caminhos citados em JSON (package.json, manifest.json). Na cópia do Gyde: 353 prédios, 416 ruas; ruas + saúde
    custam 105 ms (mediana, n = 5) sobre os 527 ms que o mapa já levava. Na cena, as ruas são linhas finas (uma
    chamada de desenho); todas só aparecem se a pessoa ligar "Dependências"; as do prédio escolhido aparecem sempre.
    Ajustes feitos olhando o resultado no próprio Gyde antes de publicar: código de terceiros (pasta vendor,
    minificado ou com cabeçalho `@license`) fica fora da saúde; ciclo só conta entre arquivos de código; arquivos
    citados por package.json/manifest.json não aparecem como "ninguém importa". O que sobra em "ninguém importa" pode
    ser carregado por texto (workers, webview); a tela diz para conferir antes de apagar.
23. **Ao vivo conferido com projetos de verdade** (`ferramentas/conferir-ao-vivo.mjs`, 19/11/2026, Windows 11, com
    internet para o npm install): site de HTML (na hora), Vite (12 s com o npm install), Next.js 15 (27 s com o npm
    install) e programa Python de console (2 s): 4 de 4 funcionaram. A primeira rodada mostrou que, num projeto Vite com
    index.html simples, o Ao vivo recomendava servir o index.html como site pronto em vez do servidor do Vite; agora uma
    ferramenta conhecida na raiz (Vite, Next.js, Angular...) vem antes do site estático. Um teste de unidade falha sem
    essa mudança e passa com ela. O teste do Ao vivo deixou de usar rmSync recursivo (usa a lista permitida).
24. **Instalador refeito da main limpa antes de publicar a 2.8.0.** O instalador tinha terminado de ser gerado enquanto
    a Fase 5 já mexia nos arquivos do servidor, que o instalador leva direto da pasta; ele poderia sair misturado. Foi
    gerado de novo a partir da main (com a Fase 4) antes da Release. Daqui em diante, o instalador de cada versão é
    gerado da main depois do merge.
25. **Revisão crítica independente (19/11/2026, um subagente lendo o código da v2.4.1 até a Fase 6).** Achou 12
    problemas; corrigidos antes de publicar mais nada:
    - um bloco de código da IA podia derrubar o servidor (saída de erro sem limite): limites de saída, e o console
      dentro da conferência guarda no máximo 100 mil caracteres;
    - no app instalado a conferência de JavaScript provavelmente não rodava nada (o processo era o próprio Gyde.exe) e
      diria "rodei e não deu erro": agora roda com o Node do Electron (`ELECTRON_RUN_AS_NODE`) e uma prova na primeira
      vez desliga a conferência se ele não executar. Conferido com o Gyde.exe empacotado: Node 24.22.1, `--permission`
      bloqueia gravação em disco;
    - o filtro do Python era só texto e dava para contornar: o Python deixou de rodar sozinho;
    - o JavaScript tinha rede: agora roda num contexto vm vazio (sem require, process, fetch, timers nem geração de
      código por texto), dentro do processo com `--permission` e memória limitada; testes tentam escapar pelo
      construtor, pelo console, por require e fetch montados em texto;
    - "Verificado" na Forja aceitava qualquer comando (até `echo ok`): só conta teste, build ou lint;
    - "Comparar respostas" não era cego (só um lado tinha a linha "Código conferido"): os dois lados passam pelo mesmo
      acabamento e conferência;
    - a medição do estilo creditava ao guia um ganho que vem da conferência: o texto agora diz isso;
    - o modo de teste da atualização aceitava `http://localhost:1@outro.site/`: o endereço é interpretado de verdade;
    - GYDE.md por atalho para fora do projeto era lido: atalho é recusado;
    - o Diagnóstico travava o servidor até 15 s procurando programas: agora é assíncrono;
    - as ruas não entendiam `./x.js` apontando para `x.ts` nem os atalhos `@/`, `~/` e `$lib/`.
    O que a revisão olhou e não achou problema: permissões dos votos, apagar-pasta, desfazer por arquivo, menções com @,
    quebra de laço, licenças e o gerador de GIF.
26. **2.11.0: revisão com uma equipe de agentes (dezembro de 2026).** O revisor achou 15 defeitos; 14 viraram teste e o
    dos arquivos de mais de 2 MB (pergunta antes) foi conferido só na leitura. Decisões:
    - comandos da Forja: lista do que pode, e não do que é perigoso. Perguntar uma vez a mais custa menos que apagar;
    - Desfazer guarda como cada arquivo ficou logo depois da mudança, e não no fim da tarefa. Efeito colateral aceito: se
      um comando que não seja de formatar mudar o arquivo depois da Forja, o Desfazer deixa o arquivo como está e avisa;
    - Svelte fica em 5.57.x: a 5.63 marca como antiga a sintaxe que a interface usa inteira (70 avisos). Trocar tudo é
      uma tarefa própria;
    - `plist` e `tar` do electron-builder: as versões corrigidas mudaram de formato e quebram a ferramenta. Não vão no app.
27. **2.12.0: qualquer assunto e fontes conferidas (dezembro de 2026).**
    - A reclamação que mais apareceu nas buscas sobre IA foi resposta errada dita com segurança. A função nova ataca isso:
      mostrar o que a fonte confirma. Só os resumos das buscas foram lidos, então nenhum número de pesquisa entra no README;
    - juntar modelos: as medições anteriores não mostraram ganho na média, por isso um modelo continua sendo o padrão. O
      segundo modelo entra onde faz diferença clara: conferir o que outro escreveu;
    - projetos estudados: Vane (MIT), gpt-researcher e morphic (Apache-2.0) para o caminho buscar, ler e citar;
      llm-council (sem licença) só como ideia de um modelo julgar o outro. Nenhum código foi copiado;
    - provedores conferidos nas páginas oficiais em 21/12/2026. Entrou: OpenRouter (50 pedidos grátis por dia). Ficaram de
      fora: Cerebras (não tem plano grátis permanente), Cohere (chave de teste, 1.000 chamadas por mês), SambaNova (20
      pedidos por dia, só para avaliação), Z.AI (a página de preços não promete um plano grátis fixo) e Cloudflare
      Workers AI (exige também o número da conta no endereço);
    - várias contas no mesmo provedor para somar limites não são uma opção: vale um provedor diferente, com uma chave cada.
28. **2.13.0: modelos medidos de novo, corrida e chaves de reserva (dezembro de 2026).**
    - Os modelos foram medidos com 40 tarefas, lendo as respostas reprovadas uma a uma. Quatro corretores estavam errados e
      foram consertados antes de a tabela valer ([avaliacao/](avaliacao/README.md#modelos-em-40-tarefas-22122026));
    - corrida em vez de espera: depois de 8 s de silêncio, outro modelo começa junto e fica quem escrever primeiro. Custa às
      vezes uma chamada a mais, e a pessoa não espera mais 45 s por um modelo travado;
    - mais de uma chave da mesma empresa: uma em uso e as outras só de reserva, para quando a empresa recusa a primeira. O
      Gyde não alterna chaves para somar cotas, nem troca no limite: os termos de teste da NVIDIA proíbem contornar as
      restrições técnicas do serviço (itens 1.1 e 4.8, lidos em 22/12/2026), e não dizem se a cota é por chave ou por conta;
    - imagem: os modelos da NVIDIA que leem imagens responderam 503 em todas as medições. Entram depois dos que provaram ler;
    - repositórios estudados em 22/12/2026. Entraram: fórmulas com o Temml (MIT), com as regras do cifrão adaptadas do chat-ui
      da Hugging Face (Apache-2.0); a ideia de levar só as partes do documento que falam da pergunta (anything-llm, MIT, e
      open-webui), escrita aqui e sem banco de vetores; e a leitura de Word, Excel e PowerPoint, com ideias do mammoth.js
      (BSD-2), do officeParser e do read-excel-file (MIT). Os avisos estão em
      [LICENCAS-DE-TERCEIROS.md](../LICENCAS-DE-TERCEIROS.md);
    - ficaram de fora: sqlite-vec, RouteLLM, litellm e GPTCache (o ganho não paga outro programa ou outro modelo rodando no
      computador da pessoa), mermaid e exceljs (peso) e as bibliotecas de animação (motion, GSAP, animate.css): o navegador e o
      Svelte já fazem o que o Gyde precisa. O banco continua sendo o SQLite do Node, com a busca de texto dele.
