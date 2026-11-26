# Nuvem: os mesmos dados no computador e no tablet

Sem a nuvem, cada navegador tem o seu próprio banco (IndexedDB): o que você cadastra no computador não aparece no tablet.
Com a nuvem ativada, todos os dados ficam num **pacote único e privado** no **Vercel Blob**, dentro do seu projeto na Vercel. Cada aparelho mantém uma cópia local e confere o pacote de tempos em tempos.

```
Computador (/admin) ──grava──▶  /api/nuvem  ──▶  Vercel Blob (privado)
                                    ▲
Tablet (/painel)   ──confere a cada 2 min──┘   (cópia local continua funcionando sem internet)
```

## Como ativar (uma vez)

1. **Crie o armazenamento.** Na Vercel, abra o projeto → aba **Storage** → **Create** → **Blob**.
   Escolha o acesso **Private** (privado) e conecte ao projeto, nos ambientes *Production* e *Preview*.
   A Vercel cria sozinha a variável que dá acesso ao armazenamento (`BLOB_READ_WRITE_TOKEN`); não copie esse valor para lugar nenhum.
2. **Crie as senhas.** Em **Settings → Environment Variables**, adicione:
   | Variável | Para quê |
   |---|---|
   | `ADMIN_SENHA` | Senha de quem edita (mín. 8 caracteres). Obrigatória. |
   | `TABLET_CHAVE` | Chave do tablet: só recebe, não edita (mín. 8). Opcional. |
3. **Publique de novo:** aba **Deployments** → nos três pontinhos do último deploy → **Redeploy**. Variáveis novas só valem depois de um deploy.
4. **Entre no computador:** abra `/admin/` e digite a `ADMIN_SENHA`.
5. **Conecte o tablet sem digitar nada nele.** No painel do tablet, toque no aviso do rodapé, **"Este tablet não está conectado à nuvem — toque aqui para conectar"**. O tablet mostra um **código de 6 números**. No computador, no Dashboard, clique em **Conectar um tablet**, digite o código e mantenha a opção **"Enviar os dados dele e editar"**. Em alguns segundos o tablet se conecta.
   Se o teclado funcionar no tablet, também dá para abrir `/conectar/` e digitar a **`ADMIN_SENHA`**.
   Os cadastros, avatares, configurações e o ranking do tablet sobem para a nuvem.
   Depois toque em **Deixar este aparelho só como exibição**: o tablet continua recebendo as alterações, e o `/admin` nele passa a pedir a senha.
6. Se o computador também tinha dados, a página `/conectar/` oferece **Juntar os dois** (recomendado) ou **Usar só os da nuvem**.

Pronto: o que você salvar no `/admin` do computador aparece no painel do tablet em até **~3 minutos**.

> Se o tablet ainda não tinha dados, pode conectar com a `TABLET_CHAVE` direto.

## Tempo real (opcional, recomendado)

Sem isto, o tablet leva até ~3 minutos para receber uma alteração. O cache gratuito do Vercel Blob segura a versão antiga por até 60 s, e o tablet confere a cada 2 min. Com o Redis gratuito da Upstash, ele recebe em **~15 segundos**:

1. Na Vercel, abra o projeto, vá na aba **Storage** e clique em **Create Database**. Escolha **Upstash → Redis** (Upstash for Redis), no plano **Free**.
2. Conecte ao projeto nos ambientes **Production** e **Preview**. A Vercel cria sozinha as variáveis `KV_REST_API_URL` e `KV_REST_API_TOKEN`. O sistema também aceita `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN`.
3. Faça **Redeploy**. No Dashboard do `/admin`, o cartão da nuvem passa a mostrar **"Tempo real ativo"**.

**Como funciona:**
- Os dados continuam no Blob. O Redis guarda só a **versão atual**: o ETag e o horário da última gravação.
- Cada aparelho com a tela aberta pergunta essa versão a cada 15 s, o que custa 1 comando.
- Quando a versão muda, o aparelho baixa o pacote **sem cache**.

**Custo:** o plano gratuito da Upstash tem 500 mil comandos por mês. Um aparelho com a tela aberta 24 h usa cerca de 173 mil por mês, então cabem dois aparelhos ligados o tempo todo, com folga. Abas escondidas ou minimizadas não perguntam.

## Como funciona

- **Quando sincroniza:** ao abrir qualquer página, a cada 2 minutos, ao voltar a internet e ao reabrir a tela. Com o Redis, também quando a versão muda (conferida a cada 15 s). No `/admin`, cerca de 1 segundo depois de cada alteração salva.
- **Por que até ~3 minutos:** as leituras usam o cache da Vercel, que é gratuito e leva até 60 s para mostrar uma gravação nova, e o tablet confere a cada 2 min. Conferir mais vezes gastaria a cota do plano gratuito sem chegar mais rápido.
- **Sem internet:** o painel continua com a última cópia salva no tablet. As alterações feitas no `/admin` ficam guardadas e sobem quando a conexão voltar. O rodapé do painel só avisa se a falta de contato durar mais de 15 minutos.
- **Duas pessoas editando ao mesmo tempo:** cada gravação só é aceita se ninguém gravou antes (controle por ETag). Se alguém gravou, as alterações são juntadas registro por registro:
  - quem mudou só de um lado vence;
  - se os dois mudaram o mesmo registro, vence a edição mais recente;
  - se um apagou e o outro editou, a edição fica, para nada sumir por engano.
- **O que vai para a nuvem:** colaboradores, avatares (imagens e animações, em partes de até 3 MB), configurações, ranking (participantes, chamados, configurações) e gamificação (configurações, ausências, auditoria).
- **O que fica em cada aparelho:** o estado da comemoração (fechada ou aberta).
- Pacotes gravados por versões antigas (com compromissos e Outlook) continuam sendo lidos; esses campos são ignorados e somem na próxima gravação.

## Segurança e privacidade

- O armazenamento é **privado**. Os dados só saem pelas rotas `/api/nuvem/*`, que exigem a sessão do aparelho, um cookie `HttpOnly` assinado com HMAC-SHA256.
  - Sem sessão: **401**.
  - Com a sessão de exibição, a gravação é recusada: **403**.
  - Pedidos de gravação vindos de outro site também são recusados.
- Nada dos colaboradores vai para o HTML gerado pelo servidor, para o código no GitHub ou para arquivos estáticos. As páginas continuam estáticas e os dados só são lidos pelo navegador depois de conectado.
- Senha errada leva 1 segundo para responder, o que dificulta tentativas em sequência.
- **Trocar `ADMIN_SENHA` ou `TABLET_CHAVE` (e fazer Redeploy) desconecta todos os aparelhos.** Use isso se um aparelho for perdido. A sessão de administração dura 180 dias e a do tablet, 400 dias.
- A tela de senha do `/admin` é só conveniência. A proteção real está no servidor: sem a senha, ninguém grava na nuvem.
- **Atenção:** com a nuvem ativa, nomes, aniversários e fotos dos colaboradores passam a ficar guardados na Vercel, e não só nos aparelhos. Confirme com a TI/encarregado de dados da instituição se isso é permitido antes de ativar.

## Limites do plano gratuito (Hobby) da Vercel

| Recurso | Limite mensal | Uso típico deste sistema |
|---|---|---|
| Armazenamento Blob | 1 GB | pacote < 4 MB + avatares |
| Operações simples (leituras fora do cache) | 10.000 | poucas: as conferências usam o cache |
| Operações avançadas (gravações) | 2.000 | 1 por alteração salva (mais as partes de imagens novas) |
| Transferência | 10 GB | baixa: o pacote só desce quando muda |

O pacote tem limite de **4 MB** (limite de corpo das funções da Vercel). Isso dá para milhares de cadastros. As imagens ficam fora do pacote.

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| Rodapé do painel: "Este tablet não está conectado à nuvem" | Abra `/conectar/` no tablet e use a chave ou a senha. |
| Dashboard: "Nuvem incompleta" | Falta alguma variável; ela aparece listada. Depois de criar, faça **Redeploy**. |
| Senha certa, mas "Senha incorreta" | A variável foi criada depois do último deploy: faça Redeploy. Confira espaços no começo ou no fim. |
| Tablet não recebe | Confira se ele está online e abra `/conectar/`: deve dizer "Conectado como exibição". Espere ~3 min. |
| "Não foi possível ler a nuvem" ou "A nuvem mudou várias vezes seguidas" | Com o `/admin` aberto e conectado, abra `/api/nuvem/diagnostico/`. A página testa cada operação do Blob (gravar, ler, listar, apagar) e mostra qual falha, sem mostrar senhas nem dados. |
| Teclado não aparece no tablet (Fully Kiosk) | Use a conexão por código (passo 5): nada é digitado no tablet. |
| Quero voltar a usar só os dados locais | Remova `ADMIN_SENHA` e o Blob do projeto e faça Redeploy. Cada aparelho fica com a cópia que já tem. |

## Desenvolvimento e testes

Sem as variáveis, o sistema funciona exatamente como antes, só com os dados locais. Para testar a nuvem no seu computador sem o Vercel Blob:

```bash
NUVEM_DEV_DIR=./.nuvem-dev/local ADMIN_SENHA=senha-teste-123 TABLET_CHAVE=chave-teste-123 npm start
```

A pasta `.nuvem-dev/` faz o papel do Blob, com a mesma regra de ETag, e está no `.gitignore`.

Os testes ficam em:

- `tests/cloud-state.test.ts`: junção de 3 vias e exportar/aplicar.
- `tests/cloud-sync.test.ts`: três aparelhos, conflitos, imagens em partes e cache desatualizado.
- `tests/cloud-session.test.ts`: senhas e cookie assinado.
- `tests/e2e/nuvem.mjs`: computador e tablet em navegadores separados.

### Arquivos

- `src/cloud/state.ts`: formato do pacote e junção.
- `src/cloud/local.ts`: ponte com o IndexedDB.
- `src/cloud/sync.ts`: rodada de sincronização e cliente HTTP.
- `src/cloud/client.ts`: ciclo automático e estado na página.
- `src/server/session.ts` e `src/server/cloudStore.ts`: sessão e armazenamento (Blob ou pasta).
- `src/app/api/nuvem/*`: rotas.
- `src/components/cloud/*`: telas.
- `src/app/conectar`: página de conexão.
