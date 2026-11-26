# Arquitetura — Smart Wall Calendar

Desde a v14 o sistema tem três partes: **ranking de chamados**, **gamificação** e **aniversários**. O `/painel` mostra o ranking, e a comemoração de aniversário aparece por cima na hora cheia.

## Visão geral

```
┌──────────────────────── Navegador do tablet (Fully Kiosk / WebView) ───────────────────────┐
│                                                                                            │
│  app/ (rotas)          /painel (ranking)  /admin  /diagnostico                             │
│     │                                                                                      │
│  components/ (interface, só apresentação)                                                  │
│     │                                                                                      │
│  engines/ (regras de negócio puras, testáveis)                                             │
│     ├─ ranking: semana, classificação, desempate, ultrapassagens                           │
│     ├─ gamificação: emblemas, medalhas e níveis derivados dos chamados                     │
│     └─ aniversários: janelas de 5 min a cada hora cheia                                    │
│     │                                                                                      │
│  services/ avatares                                                                        │
│     │                                                                                      │
│  storage/  Repository<T>  ──►  StorageDriver ──► IndexedDB  (fallback: memória)            │
│                                                                                            │
│  lib/time  relógio central + utilitários com fuso explícito                                │
└────────────────────────────────────────────────────────────────────────────────────────────┘
            ▲  HTML/CSS/JS estáticos (sem dados pessoais)      ▲ /api/nuvem (sessão + ETag, opcional)
            │                                               │
      Vercel (páginas estáticas + funções /api/nuvem)  ──►  Vercel Blob privado (pacote de dados)
            ▲
      GitHub (deploy a cada push na main)
```

## Decisões técnicas

### 1. Next.js 15.5 + Tailwind 3.4 (não as versões mais novas)
O Next.js 16 e o Tailwind 4 exigem Chrome 111+. O Android 7 recebe no máximo o Chromium 119, e um WebView sem atualização pode estar bem abaixo disso. Detalhes em [COMPATIBILIDADE.md](./COMPATIBILIDADE.md).

### 2. Páginas estáticas + funções de servidor só para a nuvem
- **Todas as páginas são pré-geradas como estáticas** (○ no build). O HTML publicado contém só a "casca" da interface. **Nenhum dado pessoal passa pelo servidor**: colaboradores, aniversários e avatares são lidos do IndexedDB **depois** que a página abre no tablet.
- Funções de servidor:
  - **`/api/nuvem/*`** (opcional): guarda um pacote único com os dados no Vercel Blob **privado** e só o entrega a aparelhos com sessão assinada. Detalhes em [NUVEM.md](./NUVEM.md). Mesmo com ela ativa, as páginas continuam estáticas: os dados só chegam ao navegador depois da página aberta, por `fetch`, e nunca entram no HTML.
- O projeto usa o modo híbrido padrão do Next.js (e não `output: "export"`), porque a exportação estática não permite rotas de API.

### 3. Repositórios como única porta para os dados
As telas e as regras de negócio dependem só de `DataStore` (`src/storage/types.ts`):

```ts
interface Repository<T> { list(); get(id); create(input); update(id, patch); remove(id); }
```

Hoje: `createLocalDataStore(driver)` → `LocalRepository` → `IndexedDBDriver` (ou `MemoryDriver`).

**Migração para PostgreSQL** (sem reescrever a aplicação):
1. Criar uma API (por exemplo, Route Handlers do Next em modo servidor, ou um serviço à parte) com as mesmas operações.
2. Escrever `ApiRepository<T> implements Repository<T>` usando `fetch`.
3. Trocar `createLocalDataStore` por `createApiDataStore` em `src/storage/index.ts`.
4. Manter o IndexedDB como cache offline (os mesmos drivers já existem).

A **nuvem** (`src/cloud/`, [NUVEM.md](./NUVEM.md)) é um passo intermediário. As telas continuam falando só com o IndexedDB, e um sincronizador em segundo plano junta o banco local com um pacote JSON no Vercel Blob (junção de 3 vias por registro, gravação condicional por ETag). Para migrar para o PostgreSQL, as rotas `/api/nuvem` podem passar a gravar no banco sem mudar o cliente, ou o sincronizador pode ser trocado pelo `ApiRepository`.

As datas ficam como texto (`"2026-11-23"`, `"09:30"`) e os IDs como UUID, formatos que viram colunas `date`, `time` e `uuid` no Postgres diretamente.

### 4. Data + hora de parede + fuso (não instantes UTC)
Datas ficam como `"2026-11-23"` e horários como `"09:30"`, sempre no fuso configurado. O instante real é calculado na hora (`zonedTimeToInstant`). Assim a semana do ranking (sábado até sexta 23:00), o expediente da gamificação e os aniversários batem com o horário local mesmo que o fuso do sistema do tablet esteja errado.

### 5. Um relógio para o app inteiro (`src/lib/time/clock.ts`)
- Um único `setTimeout`, alinhado ao segundo cheio, relendo `Date.now()` a cada tick: **sem deriva e sem contadores acumulados**.
- `useNowMinute()` só re-renderiza quando o minuto muda, o que poupa CPU no SM-T560.
- Ao voltar do segundo plano ou de uma suspensão, o relógio ressincroniza e todos os estados (ranking, comemoração) são recalculados a partir do horário real.
- `setTimeOffset()` é o **único** ponto de entrada do modo demonstração: desloca o "agora" do app sem mexer na data do tablet.

### 6. Regras de negócio puras
Os motores (`src/engines/`) serão funções `(dados, agora, fuso) → estado`, sem timers nem acesso a armazenamento. Isso permite:
- testar "sexta às 23:00", "virada do ano" e "voltou da suspensão às 10:03" com datas fixas;
- recuperar a comemoração no meio da janela de 5 min apenas recalculando a partir da hora atual.

Só o necessário é persistido (por exemplo, `CelebrationState.dismissedWindowKey` para não reabrir uma janela fechada manualmente).

### 7. Painel sem rolagem
O `/painel` é só o ranking, desenhado em 1280×800 e sem rolagem. O `ScaledStage` amplia ou reduz o conteúdo por igual (`transform: scale`, medido no evento `resize`, sem ResizeObserver, para funcionar no Chromium 66) para preencher qualquer janela, e o `FullscreenButton` usa a API de tela cheia, com o prefixo `webkit` para WebViews antigas. Com mais de 5 participantes a lista vira duas colunas. A comemoração de aniversário aparece por cima na hora cheia.

### 8. Funções removidas
O calendário, a agenda, o Outlook, tarefas e lembretes foram removidos em nov/2026 (v13 e v14). Registros antigos dessas funções ficam parados no IndexedDB dos aparelhos: nada os lê, e o pacote da nuvem não os leva mais.

### 9. Desempenho no SM-T560
- Sem blur, WebGL ou sombras grandes animadas. As animações mexem só em `transform`/`opacity`.
- Fontes do sistema e ícones SVG importados individualmente.
- Opção "reduzir animações" (`data-reduced-motion`) aplicada antes da primeira pintura pelo script de boot.
- Todos os listeners e timers são removidos ao desmontar. O relógio para sozinho quando não há inscritos.

### 10. Sincronização painel ↔ admin
Toda gravação no `/admin` chama `notifyDataChanged()` (`src/storage/events.ts`). Na mesma aba, o aviso é um evento em memória. Entre abas, é o evento `storage` do localStorage, em vez de BroadcastChannel, para funcionar em WebViews antigas. O painel também recarrega quando volta do segundo plano e, por garantia, a cada 10 minutos. Se uma recarga falhar, ele continua mostrando os últimos dados. Entre aparelhos, a nuvem com Redis entrega em ~15 s (ver NUVEM.md).

### 11. Validação separada da tela
`src/domain/validation.ts` transforma o rascunho do formulário em entidade válida, ou em erros por campo, com mensagens em português. Como é uma função pura e testada, a mesma regra vai servir para a futura API com PostgreSQL.

### 12. Modo demonstração isolado
`/painel/?demo=1` usa um banco em memória preenchido pelo gerador de `src/demo/`. Esse modo nunca grava no IndexedDB nem se mistura aos dados reais. O teste de ponta a ponta confirma isso.

### 13. Comemoração de aniversário (`engines/celebration.ts`)
- A janela é **derivada do horário**: `HH:00:00 ≤ agora < HH:05:00` no dia do aniversário, dentro da faixa de horas configurada (padrão: o dia todo). Abrir às 10:03 mostra os 2 minutos restantes. Abrir às 10:07 só mostra às 11:00.
- **A única coisa persistida** é `meta/celebration = { dismissedWindowKey: "AAAA-MM-DDTHH" }`, usada quando alguém toca em "Voltar ao ranking". A janela seguinte abre normalmente.
- Vários aniversariantes no mesmo dia formam uma tela coletiva, com a mesma janela de 5 minutos.
- Os confetes usam Canvas 2D com 55–70 partículas reaproveitadas, a ~30 quadros/s. A animação pausa quando a página fica oculta e é desligada por "Reduzir animações". Balões e bandeirinhas são CSS/SVG estáticos.

### 14. Avatares (`lib/image/avatar.ts`, `services/avatars.ts`)
- O processamento acontece no navegador com Canvas 2D. O recorte quadrado (zoom, arraste e giro de 90°) gera 512×512 px, em WebP quando o aparelho suporta (com transparência) e em PNG caso contrário. Um avatar fica tipicamente entre 10 e 120 KB.
- As imagens são salvas como **Blob no IndexedDB** e **nunca** vão para o repositório. Com a nuvem ativa, também são copiadas para o Vercel Blob privado, em partes de até 3 MB, acessíveis só pelas rotas com sessão.
- Ordem ao salvar: primeiro as imagens (a parte que pode falhar por falta de espaço), depois o colaborador e, por último, a remoção das imagens substituídas. Se algo falhar, as imagens recém-gravadas são apagadas.
- `useAvatarUrls` carrega só os avatares necessários e revoga as Object URLs que saem de uso, evitando vazamento de memória num painel ligado por dias.

### 15. Avatar animado (`lib/image/animated.ts`, `components/ui/AnimatedAvatar.tsx`)
- É uma animação **pré-renderizada** (WebP animado, GIF, APNG, MP4 ou WebM), não 3D em tempo real. O formato é detectado pelo cabeçalho do arquivo (chunk VP8X/ANIM no WebP, acTL no PNG, quadros do GIF), sem bibliotecas.
- O arquivo é guardado intacto (`kind: "animado"`). O enquadramento (zoom e posição) fica no colaborador e é aplicado com CSS na exibição. O primeiro quadro vira o avatar estático (`avatarId`), usado em todo lugar menos na comemoração.
- A animação só carrega e roda durante a comemoração. Cada vídeo toca mudo e em loop. Se `play()` falhar ou o vídeo não começar em 4 s, o painel mostra o estático. Ao fechar, o vídeo é descarregado (`removeAttribute("src")` + `load()`) para liberar o decodificador.
- Na tela coletiva, no máximo 3 animações rodam juntas (até 2 vídeos). Com animação na tela, os confetes caem de 70 para 40 partículas.
- Guia de formatos e conversão: [AVATAR-ANIMADO.md](./AVATAR-ANIMADO.md).

### 16. Privacidade
- Sem a nuvem, `/admin` não tem login de fachada: ele edita **dados locais** do aparelho e o servidor não guarda nada.
- Com a nuvem ativa, a senha é verificada **no servidor** (cookie `HttpOnly` assinado). As rotas recusam leitura sem sessão e gravação sem a sessão de administração. O portão do `/admin` no navegador é só conveniência.
- `.gitignore` bloqueia pastas e arquivos de backup e de avatares. Fotos e avatares nunca vão para o repositório.
- `robots.txt` e `X-Robots-Tag` impedem a indexação do site.

## Estrutura de pastas

```
src/
  app/                    Rotas (App Router). Páginas finas que só compõem componentes.
    layout.tsx            HTML raiz, script de boot ES5, tema
    page.tsx              Início (links)
    painel/page.tsx       Tela de parede 1280×800 (ranking + comemoração)
    admin/                Administração (dashboard, colaboradores [abas Colaboradores
                          e Aniversários], ranking, gamificação, configurações)
    diagnostico/page.tsx  Testes de compatibilidade no próprio aparelho
  components/
    painel/               Componentes do painel
    admin/                Componentes da administração
    system/               Infraestrutura de UI (AppReady)
    ui/                   Componentes reutilizáveis (Button, Field, Modal, Toast, Avatar, estilos)
  domain/types.ts         Modelos e tipos
  domain/validation.ts    Validação dos formulários (pura, testada)
  engines/                Regras de negócio puras (ranking, gamificação, aniversários, comemoração)
  demo/                   Gerador de dados de demonstração (fictícios, só em memória)
  hooks/                  usePanelData/useRankingData (painel), useCollection/useSettings (admin)
  services/               avatars.ts (imagens)
  app/api/nuvem/          Rotas da nuvem (status, entrar, sair, exibicao, estado, avatar)
  app/conectar/           Página que conecta o aparelho à nuvem
  cloud/                  Pacote da nuvem, junção de 3 vias, sincronizador (navegador)
  server/                 Sessão assinada e armazenamento (Vercel Blob ou pasta local) — só servidor
  components/cloud/       Login, portão do /admin, cartão de status, assistente de conexão
  components/ranking/     Ranking de chamados: pódio, lista, parabéns de sexta (ver RANKING.md)
  components/gamification/ Ícones, perfil, avisos de conquista (ver GAMIFICACAO.md)
  app/ranking/            Mesmo conteúdo do /painel
  lib/image/              Processamento de avatares (Canvas 2D)
  storage/
    types.ts              Contratos (Repository, StorageDriver, erros)
    drivers/              IndexedDB e memória
    repositories/         Implementação local dos repositórios
    index.ts              Abertura, fallback, diagnóstico de cota/persistência
  lib/
    time/                 Fuso, formatação pt-BR, relógio central, hooks
    compat/               Detecção de recursos e script de boot
    utils/                IDs, estado de conexão
  config/defaults.ts      Padrões (fuso, regras da comemoração, limites de imagem)
  config/gamification.ts  Catálogo de conquistas, níveis e raridades
tests/                    Testes de lógica (Vitest)
tests/e2e/                Testes de ponta a ponta em navegador real (puppeteer-core)
docs/                     Esta documentação
```

## Roteiro das fases

| Fase | Entrega | Situação |
|---|---|---|
| 1 | Arquitetura, configuração, armazenamento, fuso, relógio, compatibilidade | ✅ concluída |
| 2–4 | Painel com calendário e agenda, destaques 60/30/15 (removidos na v14) | — |
| 5 | Colaboradores, upload/recorte de avatar, tela de aniversário | ✅ concluída |
| extra | Avatar animado, nuvem entre aparelhos | ✅ concluída |
| 6 | ~~Clima, backup/restauração~~ — removida a pedido (a nuvem substitui o backup) | — |
| extra | Ranking semanal de chamados (pódio, parabéns de sexta) | ✅ concluída |
| extra | Gamificação (emblemas, medalhas, níveis, admin com auditoria) | ✅ concluída |
| ajuste (v13) | Tarefas e lembretes removidos | ✅ |
| ajuste (v14) | Calendário, agenda e Outlook removidos: o sistema fica só com ranking, gamificação e aniversários, e o `/painel` mostra só o ranking. Endereços antigos do admin levam ao Dashboard. | ✅ |
| 7 | Testes completos, modo demonstração, guia do Fully Kiosk | próxima |
