# engines/

Regras de negócio **puras**: funções `(dados, agora, fuso) → estado`, sem timers, sem React e sem armazenamento.

- `ranking.ts`: semana (sábado até sexta 23:00), classificação, desempate e histórico de ultrapassagens.
- `gamification.ts`: emblemas, medalhas e níveis derivados dos lançamentos (ver docs/GAMIFICACAO.md).
- `birthdays.ts`: aniversariantes do dia e próximos aniversários.
- `celebration.ts`: janelas de 5 min a cada hora cheia, comemoração coletiva.
