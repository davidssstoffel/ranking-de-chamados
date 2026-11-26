# Smart Wall Calendar

Painel de parede para tablet em modo quiosque com o **ranking semanal de chamados**, a **gamificação** da equipe (emblemas, medalhas e níveis) e a **comemoração de aniversários** dos colaboradores. Otimizado para **1280 × 800 em paisagem** (Samsung Galaxy Tab E SM-T560, Android 7, Fully Kiosk Browser).

- **Sem banco de dados externo:** os dados ficam no IndexedDB do aparelho. Opcionalmente, a nuvem (Vercel Blob privado) compartilha os dados entre computador e tablet.
- **Páginas estáticas:** nenhum dado pessoal vai para o HTML do servidor nem para o repositório.
- **Preparado para PostgreSQL:** a camada de repositórios pode ser trocada por uma API ([docs/ARQUITETURA.md](docs/ARQUITETURA.md)).

> Desde a v14 o sistema **não tem mais calendário, agenda nem Outlook**: o `/painel` mostra só o ranking. No dia do aniversário de alguém, a tela comemorativa aparece por cima do ranking por 5 minutos em cada hora cheia.

## Requisitos

- **Node.js 20.9+** (recomendado 22 LTS) e npm
- VS Code (opcional) com a extensão *Tailwind CSS IntelliSense*
- No tablet: Android System WebView **66+** (recomendado **119**). Veja [docs/COMPATIBILIDADE.md](docs/COMPATIBILIDADE.md).

## Começando

```bash
npm install        # instala dependências (versões fixadas)
npm run dev        # http://localhost:3000
```

Rotas:

| Rota | Uso |
|---|---|
| `/painel/` | Tela de parede com o ranking (é esta URL que vai no Fully Kiosk) |
| `/ranking/` | O mesmo que `/painel/` |
| `/painel/?demo=1` | Painel com dados fictícios em memória (não grava nada) |
| `/painel/?preview=<id>` | Pré-visualiza a comemoração de um colaborador (não grava nada) |
| `/admin/` | Cadastros e configurações **deste aparelho** |
| `/admin/colaboradores/` | Colaboradores (avatar, foto animada) e, na aba **Aniversários**, os de hoje e os próximos |
| `/admin/ranking/` | Participantes, lançamento de chamados (+1, −1, rejeitado) e exibição |
| `/admin/gamificacao/` | Expediente, regras de nível, ausências, catálogo de conquistas e auditoria |
| `/diagnostico/` | Teste de compatibilidade do navegador/WebView |

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Build de produção (páginas estáticas + rotas da nuvem) |
| `npm start` | Roda o build localmente em http://localhost:3000 (rode `build` antes) |
| `npm run typecheck` | Verificação de tipos TypeScript |
| `npm test` | Testes de lógica (Vitest) |
| `npm run check:compat` | Garante que o JavaScript (≤ ES2018) e o CSS gerados funcionam no Chromium 66+ |
| `npm run verify` | Tudo acima em sequência. Rode antes de cada push |

## ⚠️ Onde os dados ficam

Sem configuração extra, os dados são salvos **no navegador em que foram cadastrados**. Abrir `/admin` no computador **não** edita os dados do tablet: são bancos diferentes.

Para editar no computador e ver no tablet, ative a **nuvem** (Vercel Blob privado + senha). O passo a passo está em [docs/NUVEM.md](docs/NUVEM.md). Com ela ativa, cada aparelho guarda uma cópia local, continua funcionando sem internet e recebe as alterações em até ~3 minutos.

Também apagam os dados locais: limpar os dados do Fully Kiosk ou do WebView, desinstalar o app ou trocar o domínio do site. Com a nuvem ativa, basta conectar o aparelho de novo para receber tudo.

**Nunca** coloque backups, fotos ou avatares de colaboradores no repositório. O `.gitignore` já bloqueia os nomes padrão.

## Deploy (GitHub + Vercel)

1. Crie um repositório no GitHub (de preferência **privado**) e envie o projeto:
   ```bash
   git init
   git add .
   git commit -m "Smart Wall Calendar — fase 1"
   git branch -M main
   git remote add origin https://github.com/SEU-USUARIO/smart-wall-calendar.git
   git push -u origin main
   ```
2. Em [vercel.com](https://vercel.com) → **Add New → Project** → importe o repositório.
   A Vercel detecta o Next.js sozinha e não precisa de configuração extra.
3. **Deploy.** A cada `git push` na `main`, a Vercel publica de novo automaticamente.
4. Variáveis de ambiente são opcionais (veja `.env.example`). Para compartilhar os dados entre aparelhos, veja [docs/NUVEM.md](docs/NUVEM.md).

## Fully Kiosk Browser (resumo — guia completo na Fase 7)

- **URL inicial:** `https://SEU-PROJETO.vercel.app/painel/` (com a barra final)
- Orientação **paisagem** e **tela sempre ligada**
- Modo tela cheia / ocultar barras do Android
- Iniciar com o sistema
- Recarregar ao reconectar à rede

Os nomes exatos das opções variam entre versões do Fully Kiosk. Antes de deixar o tablet na parede, abra `/diagnostico/` nele e confira se todos os itens obrigatórios estão verdes.

## Documentação

- [docs/ARQUITETURA.md](docs/ARQUITETURA.md): camadas, decisões técnicas, migração para PostgreSQL e roteiro
- [docs/COMPATIBILIDADE.md](docs/COMPATIBILIDADE.md): requisitos de WebView, versões das bibliotecas e limitações
- [docs/AVATAR-ANIMADO.md](docs/AVATAR-ANIMADO.md): formatos, conversão com ffmpeg e configuração de autoplay no Fully Kiosk
- [docs/NUVEM.md](docs/NUVEM.md): mesmos dados no computador e no tablet (Vercel Blob privado, senhas, limites)
- [docs/RANKING.md](docs/RANKING.md): ranking semanal de chamados (pódio, parabéns de sexta, ultrapassagens)
- [docs/GAMIFICACAO.md](docs/GAMIFICACAO.md): emblemas, medalhas, níveis e o admin de gamificação
