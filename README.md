# Sala da TI

Painel de parede em forma de jogo: cada pessoa da equipe tem uma mesa e, conforme fecha chamados na semana, o
personagem acorda, trabalha, atende o telefone, vistoria os racks e assim por diante. O ranking semanal, as
medalhas, a coroa de sexta-feira e o chefe Thiago Morais fazem parte do jogo.

- Jogo: `public/andar-da-ti.html` (arquivo único). Abre em `/ranking`, `/` e `/painel`.
- API: `src/app/api/andar/route.ts`. Guarda usuários, senhas (scrypt com sal) e chamados no Vercel Blob privado.
- Armazenamento: `src/server/cloudStore.ts`.

## Acesso

- Quem não entrou só vê o jogo.
- Usuário comum: registra chamado para si, rejeita e conclui de novo os chamados que estão no próprio nome, chama o Thiago e troca a própria senha.
- Administradores: tudo isso e também rejeitar/excluir chamados, importar a planilha (.xlsx/.csv) do sistema de chamados (código, status e atendente pelo primeiro nome) e gerenciar usuários.
- Contas iniciais (senha `123456`, a troca é pedida no primeiro acesso): david, taynara, daniel, gustavo, samuel.

## Temas de datas comemorativas

O cenário muda sozinho pela data (decoração, luzes, toucas nos personagens, partículas): Natal (1/12 a 31/12), Halloween (1/10 a 31/10),
Ano Novo (1 a 6/1), Carnaval (sexta a quarta de cinzas), Páscoa (semana da Páscoa), Dia da Mulher (6 a 8/3), Dia dos Namorados (8 a 12/6),
Festa Junina (resto de junho), Independência (1 a 7/9) e Black Friday (4 dias antes a 3 dias depois). As datas ficam em `themeAt` no jogo.
No painel de testes (tecla `T`) há botões para forçar cada tema, simular uma data e chamar o Danilo (Batman, Superman, sem fantasia, por cada entrada) e o Igor.

## Variáveis de ambiente

Veja `.env.example`. `ANDAR_SECRET` e um Blob store privado conectado ao projeto são obrigatórios.

## Desenvolvimento

```
npm install
npm run typecheck
NUVEM_DEV_DIR=./.dados-dev ANDAR_SECRET=uma-chave-longa-qualquer npm run dev
```
