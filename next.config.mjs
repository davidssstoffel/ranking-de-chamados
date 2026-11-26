/**
 * Configuração do Next.js — Smart Wall Calendar
 *
 * Decisões importantes (ver docs/ARQUITETURA.md):
 *
 * 1. Modo híbrido: TODAS as páginas continuam pré-geradas como estáticas
 *    (○ no build) — nada é renderizado com dados pessoais no servidor e os
 *    dados (colaboradores, ranking, avatares) vivem no IndexedDB do aparelho.
 *    As funções de servidor são só as da nuvem opcional (/api/nuvem/*).
 *
 * 2. `trailingSlash: true` — URLs com barra final (/painel/), iguais às da
 *    versão estática.
 *
 * 3. `images.unoptimized` — o otimizador de imagens do Next exige servidor.
 *    Os avatares são otimizados no próprio navegador (Canvas 2D) na Fase 5.
 *
 * 4. A transpilação segue o "browserslist" do package.json (Chrome 64+),
 *    compatível com WebViews antigas do Android 7. O script
 *    `npm run check:compat` confirma que o bundle final não contém sintaxe
 *    mais nova que ES2017.
 */

/**
 * Identificador desta publicação. O painel compara com o do servidor e se
 * recarrega sozinho quando sai uma versão nova (o Fully Kiosk deixa a página
 * aberta por dias).
 */
const BUILD_ID = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || "dev";

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { NEXT_PUBLIC_BUILD_ID: BUILD_ID },
  trailingSlash: true,
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  // Mapas de código no navegador não são necessários no tablet e pesam.
  productionBrowserSourceMaps: false,
  experimental: {
    // Importa só os ícones usados do lucide-react.
    optimizePackageImports: ["lucide-react", "date-fns"],
  },
  // O jogo "Andar da TI" (public/andar-da-ti.html) responde em /ranking.
  async rewrites() {
    return { beforeFiles: [{ source: "/ranking", destination: "/andar-da-ti.html" }], afterFiles: [], fallback: [] };
  },
  // Endereços da agenda (removida): levam para o início da administração.
  async redirects() {
    return [
      { source: "/andar-da-ti", destination: "/ranking/", permanent: false },
      { source: "/andar-da-ti.html", destination: "/ranking/", permanent: false },
      { source: "/admin/compromissos/", destination: "/admin/", permanent: false },
      { source: "/admin/calendarios/", destination: "/admin/", permanent: false },
      { source: "/admin/tarefas/", destination: "/admin/", permanent: false },
      { source: "/admin/lembretes/", destination: "/admin/", permanent: false },
      // Aniversários virou uma aba de Colaboradores.
      { source: "/admin/aniversarios/", destination: "/admin/colaboradores/?aba=aniversarios", permanent: false },
    ];
  },
};

export default nextConfig;
