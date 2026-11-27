# Sala da TI

Painel de parede em forma de jogo: cada pessoa da equipe tem uma mesa e, conforme fecha chamados na semana, o
personagem acorda, trabalha, atende o telefone, vistoria os racks e assim por diante. O ranking semanal, as
medalhas, a coroa de sexta-feira e o chefe Thiago Morais fazem parte do jogo.

- Jogo: `public/andar-da-ti.html` (arquivo único). Abre em `/ranking`, `/` e `/painel`.
- API: `src/app/api/andar/route.ts`. Guarda usuários, senhas (scrypt com sal) e chamados no Vercel Blob privado.
- Armazenamento: `src/server/cloudStore.ts`.

## Acesso

- Quem não entrou só vê o jogo.
- Usuário comum: registra chamado para si, conclui de novo um chamado seu rejeitado, chama o Thiago e troca a própria senha.
- Administradores: tudo isso e também rejeitar/excluir chamados, importar o relatório do sistema de chamados e gerenciar usuários.
- Contas iniciais (senha `123456`, a troca é pedida no primeiro acesso): david, taynara, daniel, gustavo, samuel.

## Variáveis de ambiente

Veja `.env.example`. `ANDAR_SECRET` e um Blob store privado conectado ao projeto são obrigatórios.

## Desenvolvimento

```
npm install
npm run typecheck
NUVEM_DEV_DIR=./.dados-dev ANDAR_SECRET=uma-chave-longa-qualquer npm run dev
```
