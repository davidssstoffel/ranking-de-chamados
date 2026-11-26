# Compatibilidade — Samsung Galaxy Tab E (SM-T560) / Android 7 / Fully Kiosk

## Resumo

| Item | Valor |
|---|---|
| Motor que executa o site | **Android System WebView** (o Fully Kiosk não tem motor próprio) |
| Chromium **mínimo** suportado | **66** |
| Chromium **recomendado** | **119**: é a última versão do Chrome/WebView publicada para Android 7 |
| Alvo de transpilação do JavaScript | Chrome 64 (`browserslist` no `package.json`) |
| Verificação automática do bundle | `npm run check:compat`: o JS não pode passar de ES2018, e `scripts/check-css.mjs` barra `inset`, `:is()`, `:where()` fora do preflight, `color-mix`, `oklch`, `@layer`, `@property`, `aspect-ratio`, `backdrop-filter` e container queries |
| Página de teste no próprio tablet | `/diagnostico/` |

## Por que essas versões de bibliotecas

| Biblioteca | Versão usada | Motivo |
|---|---|---|
| **Next.js** | **15.5.x** (linha de manutenção) | O Next.js 16 exige Chrome 111+. O Next.js 15 tem como base o Chrome 64 e continua recebendo correções de segurança na linha 15.5. |
| **Tailwind CSS** | **3.4.x** | O Tailwind 4 depende de `@property`, `color-mix()` e cascade layers (Chrome 111+). A própria documentação recomenda ficar na v3.4 para navegadores antigos. |
| **React** | 19.1.x | Compatível com Next 15 e transpilado para o alvo acima. |
| IndexedDB | wrapper próprio | Sem a lib `idb`: controle total da sintaxe, timeout de abertura e fallback por cursor. |
| Ícones | lucide-react | SVG inline, sem fonte de ícones para baixar, e só os ícones usados entram no bundle. |
| Fontes | do sistema (Roboto) | Nenhum download: carrega instantâneo, inclusive offline. |

> **Atualizações futuras:** **não** atualize para Next 16 nem para Tailwind 4 enquanto o tablet estiver no Android 7.
> Ao atualizar qualquer dependência, rode `npm run verify`. O passo `check:compat` falha se entrar sintaxe nova no bundle.

## Recursos por versão do Chromium (o que o projeto usa)

| Recurso | Chromium | Uso no projeto | Fallback |
|---|---|---|---|
| Object rest/spread, async/await | 60 / 55 | Código transpilado | — |
| Cores `rgb(r g b / a)` (sintaxe com espaços) | 65 | Opacidade das cores do tema | — (por isso o mínimo é 66) |
| `gap` em **CSS Grid** | 66 | Layout em colunas | — (por isso o mínimo é 66) |
| `gap` em **flexbox** | 84 | **Evitado** no layout do painel | Margens (`mr-*`, `space-y-*`) |
| `:where()` | 88 | Só no preflight do Tailwind | Regra equivalente em `globals.css`, dentro de `@layer base` (fora da camada, ela anularia classes como `bg-accent`) |
| Propriedade `inset` (`inset-0` do Tailwind) | 87 | **Evitada**: usamos `top/right/bottom/left` | Checagem automática no build |
| `-webkit-line-clamp` | 14 (com prefixo) | Textos longos em até 2 linhas | — |
| `Intl.DateTimeFormat` com `timeZone` | 24 | Fuso America/Sao_Paulo | Fuso do aparelho + aviso |
| `formatToParts` | 57 | Decompor data/hora | Leitura por expressão regular |
| `hourCycle` | 73 | **Não usado** (`hour12:false` + normalização de "24") | — |
| `crypto.randomUUID` | 92 | IDs | `getRandomValues` |
| `structuredClone` | 98 | **Não usado** | — |
| Blobs no IndexedDB | 38 | Avatares | Testado em tempo de execução (`supportsBlobs`) |
| Service Worker / Cache API | 40 / 43 | Offline (Fase 6) | Detectado; sem ele o app só funciona online após recarregar |
| `navigator.storage.persist()` | 55 | Pedir para o navegador não apagar dados | Detectado e opcional |
| `backdrop-filter` (blur) | 76 | **Não usado** (pesado na GPU do SM-T560) | — |
| WebGL / Three.js | — | **Não usado** | Confetes em Canvas 2D/CSS (Fase 5) |

## Proteções implementadas

1. **Script de inicialização em ES5** (`src/lib/compat/boot-script.ts`), inline no `<head>`. Se o React não iniciar em 20 s, mostra na tela a versão do WebView detectada e o que fazer, em vez de uma tela preta na parede.
2. **Páginas estáticas**: o tablet só baixa HTML/CSS/JS pré-gerados. As funções de servidor (`/api/nuvem/*`) são opcionais: se falharem, o painel continua com os últimos dados salvos no aparelho.
3. **Relógio sem deriva**: cada tick relê `Date.now()`. Ao voltar da suspensão (`visibilitychange`/`pageshow`/`focus`) o relógio ressincroniza na hora.
4. **IndexedDB com timeout**: alguns WebViews nunca respondem à abertura do banco. Depois de 5 s o app passa a usar memória e mostra um aviso.

## Como conferir e atualizar o WebView do tablet

1. No tablet, abra `https://SEU-PROJETO.vercel.app/diagnostico/` **dentro do Fully Kiosk**. A primeira linha mostra a versão do Chromium.
2. Se for menor que 119, atualize:
   - **Play Store** → procure "Android System WebView" (e "Google Chrome") → Atualizar.
   - No Android 7, o WebView pode ser fornecido pelo **próprio Chrome**. Em *Configurações → Opções do desenvolvedor → Implementação do WebView* dá para ver e escolher qual está ativo.
   - **ROM sem Play Store:** instale o APK oficial do *Android System WebView* 119 para **arm-v7a / Android 7.0+** de uma fonte confiável e depois selecione-o em *Implementação do WebView*.
3. Reabra `/diagnostico/` e confirme que os itens **obrigatórios** estão verdes.

## Caso real: SM-T560 com WebView 59

O tablet do projeto veio com o **WebView 59**, abaixo do mínimo. A solução que funcionou:

1. Instalar o APK oficial do WebView/Chrome **119** para **arm-v7a / Android 7.0+**.
2. Selecionar a versão nova em *Opções do desenvolvedor → Implementação do WebView*.
3. **Reiniciar o tablet.** Sem reiniciar, o Fully Kiosk continuava mostrando a versão 59.
4. Conferir em `/diagnostico/`: todos os itens obrigatórios ficaram OK.

Se o tablet for restaurado de fábrica, ou se a ROM for trocada, repita esses passos.

## Limitações conhecidas

- **Dados por navegador:** o IndexedDB pertence a um navegador e a uma origem (domínio). O `/admin` aberto no computador **não** vê os dados do tablet. A transferência entre aparelhos é feita por backup (Fase 6).
- **Limpar dados do Fully Kiosk / do WebView apaga os registros.** Exporte backups com regularidade.
- **Domínio diferente = banco diferente:** trocar a URL (por exemplo, de `*.vercel.app` para um domínio próprio) começa com o banco vazio. Exporte o backup antes e importe depois.
- **Cota de armazenamento:** em aparelhos com pouco espaço livre, o navegador pode recusar gravações (`QuotaExceededError`). O app informa o erro. Os avatares são reduzidos para 512 px (Fase 5) para economizar espaço.
- **Notificações em segundo plano:** não são usadas (requisito). Os alertas só aparecem com o painel aberto.
- **Tela cheia, tela sempre ligada e inicialização automática** são configuradas no Fully Kiosk, não pelo site.
