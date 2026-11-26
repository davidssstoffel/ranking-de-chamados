# Gamificação do ranking de chamados

Camada de diversão **por cima** do ranking: nada aqui altera a pontuação.

## Como funciona
- As conquistas são **calculadas** a partir dos chamados (+1, −1, rejeitado), das ausências, das configurações e da auditoria (`src/engines/gamification.ts`). Isso torna o cálculo idempotente: o mesmo resultado em qualquer aparelho, sem duplicar, e reprocessar é seguro.
- Correções do admin (revogar, conceder, desfazer, reprocessar, configurar) são registros de auditoria imutáveis aplicados por cima do cálculo.
- Fuso: o configurado no app (padrão America/Sao_Paulo). A semana vai de sábado até sexta 23:00. O campeão é apurado na sexta, no fim do expediente.

## Conquistas
- **Emblemas diários**: Juninho (1–2), Dinossauro (3), Mago (4–5), Ninja (6), Alienígena (7–9), Máquina (10+). Só vale a maior faixa do dia. Além disso: Tartaruga, Fantasma, Agente do Caos, The Flash, Sobrevivente, Movido a Café, Apagador de Incêndios e Foguete.
- **Níveis 0–10** (Recruta … O GOAT dos Chamados): vencer a semana sobe 1 nível. Depois de N semanas sem vencer (padrão 2), perde 1 nível por semana. Semanas inteiras de ausência e semanas sem campeão não contam. Medalhas nunca são apagadas.
- **Medalhas positivas e negativas**: veja o catálogo em `/admin/gamificacao`. As negativas são só humor e podem ser desligadas.
- **Raridades**: Comum, Incomum, Rara, Épica, Lendária, Mítica (com brilho animado).
- **Ícones**: só emojis do Unicode 9 ou anterior (Android 7). Se um emoji não existir no aparelho, aparece a inicial do nome.

## Telas
- `/ranking`: nível, 🏆 da semana anterior, 🔥 sequência e emblemas de hoje ao lado dos nomes. Toque no avatar para abrir o perfil, que tem 4 abas: Visão geral, Emblemas diários, Galeria, Histórico. O botão "🏆 Conquistas" mostra o histórico da equipe. A notificação "Conquista desbloqueada!" aparece ao vivo.
- `/admin/gamificacao`:
  - expediente, dias úteis, feriados;
  - desempate (quem chegou primeiro, ou menos rejeitados), perda de nível, conquistas negativas;
  - férias, folgas e afastamentos;
  - catálogo: ativar, editar, criar a partir de modelos, apagar as criadas;
  - histórico com Revogar (exige motivo) e Conceder manualmente;
  - reprocessar semana;
  - auditoria com Desfazer.

## Dados ("migrations")
- IndexedDB v3: novas stores `gamificationAbsences` e `gamificationAudit`, além do registro `gamification-settings`. A atualização só cria o que falta e não mexe em dados existentes.
- Pacote da nuvem v3: inclui configurações, ausências e auditoria. A versão antiga continua sendo lida.
- Nenhum dado fictício: tudo começa vazio e só nasce dos chamados reais.

## Testes
- `tests/gamification.test.ts`: 13 cenários (empates, sequências, perda de nível, ausências, feriados, revogar/desfazer, idempotência).
- `tests/e2e/gamificacao.mjs`: notificação ao vivo, perfil no computador e no celular, admin, auditoria, pontuação intacta.
