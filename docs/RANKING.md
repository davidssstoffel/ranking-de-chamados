# Ranking de chamados

Competição semanal da equipe: quem fecha mais chamados fica em primeiro no pódio.

## Onde aparece

- **`/painel/`** (página inicial do Fully Kiosk): o ranking ocupa a tela inteira. Desde a v14 o sistema não tem mais calendário nem agenda.
- **`/ranking/`**: mesmo conteúdo do `/painel/`, mantido para quem já usa esse endereço.
- **Qualquer tamanho de tela:** o painel foi desenhado para 1280×800 e aumenta ou diminui por igual para ocupar a janela inteira (TV 1920×1080, monitor 2560×1440, notebook 1366×768…), acompanhando na hora quando a janela muda de tamanho. Se o formato da janela for diferente de 16:10, o conteúdo fica centralizado e o espaço extra é dividido entre as bordas, sem barras pretas.
- **Tela cheia:** mexa o mouse e clique em **Tela cheia** no canto inferior direito, ou aperte **F**. Isso esconde a barra de endereço, as abas e a barra de tarefas do Windows. Para sair, use o mesmo botão, **F** ou **Esc**. O navegador só permite entrar em tela cheia depois de um clique ou tecla, então após recarregar a página (por exemplo, quando sai uma versão nova) é preciso clicar de novo. Para um PC dedicado só ao painel, abra o Chrome em modo quiosque, que já começa em tela cheia: `chrome.exe --kiosk https://smart-wall-calendar.vercel.app/painel/`.
- No dia do aniversário de um colaborador, a **comemoração** aparece por cima do ranking por 5 minutos em cada hora cheia. "Voltar ao ranking" fecha a comemoração daquela hora.

## A tela

- **Pódio:**
  - 2º à esquerda, 1º no centro (mais alto) e 3º à direita;
  - com **foto PNG sem fundo**, a pessoa aparece solta em cima do pódio, sem círculo e sem borda. Sem esse tipo de foto, aparece o avatar redondo com a medalha da posição;
  - o líder ganha a **coroa**.
- **Lista:**
  - todos os participantes com a posição, o total da semana, o **"+N hoje"** e, em vermelho, os **rejeitados de hoje**;
  - **na frente do nome**, o destaque mais recente da pessoa, com o horário: "Ultrapassou João e assumiu a liderança!", "Caiu para 2º lugar.", "Teve 1 chamado rejeitado.";
  - com mais de 5 participantes, a lista fica em duas colunas.
- **Ultrapassagens:** ficam **escondidas**, para o ranking aparecer maior e centralizado. Abrem no botão **⚡ Ultrapassagens** do cabeçalho e fecham no **X** ou tocando fora. Mostram tudo o que aconteceu na semana, do mais recente para o mais antigo. Por exemplo:
  - "Maria ultrapassou João e assumiu a liderança!"
  - "João caiu para 2º lugar."
  - "Pedro fechou 5 chamados e subiu uma posição, ultrapassando Carla (agora 3º)."
  - "João abriu o placar da semana!"
  - "Maria teve 1 chamado rejeitado e caiu para 2º lugar."
  - Toques seguidos da mesma pessoa, sem ninguém no meio e com menos de 30 min entre eles, contam como um lote só ("fechou 5 chamados").
- **Aviso em destaque:** quando alguém assume a liderança ou sobe de posição, a frase aparece grande na parte de baixo da tela por 12 segundos. O histórico também aparece no /admin.
- **Cabeçalho:** a semana (sábado a sexta), quanto falta para zerar e o relógio.
- **Números:** quando mudam, dão um "pulo". A tela se atualiza sozinha:
  - no mesmo aparelho, na hora;
  - em outro aparelho, pela nuvem, em **~15 segundos** com o Redis (tempo real, ver NUVEM.md), ou em até ~3 minutos sem ele.

## Semana, parabéns e zerar

| Quando | O que acontece |
|---|---|
| Sábado 00:00 → sexta 22:59 | Ranking da semana |
| **Sexta**, da hora configurada (padrão **17:00**) até 23:00 | Tela de **parabéns** ao 1º lugar: avatar grande com coroa, confete, total de chamados, 2º e 3º lugares |
| **Sexta 23:00** | **Zera.** A partir daí os lançamentos já contam para a semana que começa no sábado |

- **Empate:** fica na frente quem chegou primeiro àquele número.
- **Ninguém pontuou:** não há tela de parabéns.
- **Semanas anteriores:** os campeões aparecem no histórico do /admin. Nenhum lançamento é apagado.

## Administração (/admin → Ranking)

- **Placar da semana:** um cartão por pessoa.
  - **+1 chamado** soma um.
  - **−** tira um, para corrigir um toque errado. Não gera aviso.
  - **Chamado rejeitado (−1)** tira um do placar **e** aparece como destaque ("teve 1 chamado rejeitado") no ranking e no histórico.
  - **✎** permite **digitar o total** da semana.
- **Participantes:**
  - nome e cor;
  - avatar:
    - **foto PNG sem fundo** (recomendado). As sobras transparentes em volta são cortadas sozinhas, e a foto é reduzida para no máximo 640 px. Se a imagem não tiver fundo transparente, o sistema avisa;
    - foto comum, que vira um círculo e tem recorte manual;
    - o avatar de um colaborador já cadastrado;
    - sem foto (iniciais na cor escolhida);
  - **Participa do ranking** desligado tira a pessoa do placar (férias, saída da equipe) sem apagar o histórico. **Excluir** apaga a pessoa e os lançamentos dela.
- **Exibição:** título da tela e a hora dos parabéns de sexta.
- **Limpar dados de teste:**
  - **Zerar o placar desta semana**;
  - **Apagar todos os chamados e o histórico**, que mantém os participantes e as fotos;
  - **Apagar tudo**, inclusive os participantes.
  - Cada opção pede confirmação, e a limpeza vale para todos os aparelhos.

## Como os números são guardados

Cada toque em **+1**, **−1** ou cada total digitado vira um **lançamento** (`+1`, `−1` ou a diferença para o total). O placar é a soma dos lançamentos da semana. Os números nunca ficam negativos.

Assim, dois computadores podem lançar ao mesmo tempo e a nuvem **soma tudo**, sem um apagar o do outro. Há teste automático para isso.

- **Arquivos:**
  - `src/engines/ranking.ts`: semana, placar, empate e parabéns. Funções puras, testadas em `tests/ranking.test.ts`.
  - `src/components/ranking/`: telas.
  - `src/components/admin/RankingManager.tsx`: administração.
  - `src/hooks/useRankingData.ts`: leitura dos dados.
- **Banco local:** foi para a versão 2, com as lojas `rankingParticipants` e `rankingEntries`. A atualização é automática.
- **Pacote da nuvem:** foi para a versão 2. Um aparelho com a versão antiga do site recusa o pacote em vez de apagar o ranking. Basta recarregar a página nesse aparelho.
- **Demonstração:** `/ranking/?demo=1` mostra dados fictícios.
- **Simular outro horário:** `?agora=2026-11-27T18:00` simula a sexta às 18:00 para conferir a tela de parabéns. Funciona com os dados reais ou com `demo=1`. O horário só muda nessa aba.
- **Histórico de ultrapassagens:** `moveHistory()` em `src/engines/ranking.ts` refaz a semana lançamento a lançamento. Os textos são gerados a partir dos dados, sem nada gravado a mais, por isso também funcionam em quem só exibe.
