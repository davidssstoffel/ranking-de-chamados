/**
 * Sala da TI
 *
 * O jogo é um único arquivo estático (public/andar-da-ti.html). A única parte de servidor é a
 * API /api/andar, que guarda usuários, senhas e chamados no Vercel Blob (privado).
 * O jogo aparece em /ranking e também em / e /painel (endereços que o tablet pode usar).
 */
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async rewrites() {
    const game = "/andar-da-ti.html";
    return {
      beforeFiles: [
        { source: "/", destination: game },
        { source: "/ranking", destination: game },
        { source: "/painel", destination: game },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async redirects() {
    return [
      { source: "/andar-da-ti", destination: "/ranking", permanent: false },
      { source: "/andar-da-ti.html", destination: "/ranking", permanent: false },
    ];
  },
};

export default nextConfig;
