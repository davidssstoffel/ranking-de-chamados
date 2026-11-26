import type { Config } from "tailwindcss";

/**
 * Tema baseado em variáveis CSS (definidas em src/app/globals.css) para que
 * Dark/Light Mode troquem sem recompilar. As cores usam formato RGB separado
 * por espaço ("15 23 42") para permitir opacidade (`bg-surface/60`) sem
 * depender de color-mix(), que não existe em WebViews antigas.
 */
const withVar = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  darkMode: ["class", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        bg: withVar("bg"),
        surface: withVar("surface"),
        "surface-2": withVar("surface-2"),
        border: withVar("border"),
        fg: withVar("fg"),
        muted: withVar("muted"),
        accent: withVar("accent"),
        // Prioridades / alertas (Fase 4)
        "alert-60": withVar("alert-60"), // amarelo — 60 min
        "alert-30": withVar("alert-30"), // laranja — 30 min
        "alert-15": withVar("alert-15"), // vermelho/âmbar intenso — 15 min
        "alert-now": withVar("alert-now"), // em andamento
        ok: withVar("ok"),
        // Categorias de compromisso
        "cat-reuniao": withVar("cat-reuniao"),
        "cat-reserva": withVar("cat-reserva"),
        "cat-evento": withVar("cat-evento"),
        "cat-compromisso": withVar("cat-compromisso"),
        "cat-aviso": withVar("cat-aviso"),
        "cat-outros": withVar("cat-outros"),
      },
      fontFamily: {
        // Fontes do sistema: zero download. No Android 7 resolve para Roboto.
        sans: [
          "Roboto",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
      },
      fontSize: {
        // Escala pensada para leitura a 1,5–3 m de distância em 9,6".
        clock: ["5.5rem", { lineHeight: "1", letterSpacing: "-0.02em" }],
      },
      borderRadius: {
        card: "1.25rem",
      },
      keyframes: {
        // Só transform/opacity: animações baratas, compostas pela GPU.
        "soft-pulse": {
          "0%, 100%": { transform: "scale(1)", opacity: "1" },
          "50%": { transform: "scale(1.015)", opacity: "0.92" },
        },
        "fade-in": {
          from: { opacity: "0", transform: "translateY(6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        // Comemoração de aniversário
        "pop-in": {
          "0%": { opacity: "0", transform: "scale(0.6)" },
          "70%": { opacity: "1", transform: "scale(1.06)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        rise: {
          from: { opacity: "0", transform: "translateY(28px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "float-slow": {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-14px)" },
        },
        // Ranking: pódio subindo e número "pulando" quando muda
        "grow-up": {
          from: { transform: "scaleY(0.05)", opacity: "0.4" },
          to: { transform: "scaleY(1)", opacity: "1" },
        },
        bump: {
          "0%": { transform: "scale(1)" },
          "35%": { transform: "scale(1.25)" },
          "100%": { transform: "scale(1)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "0% 50%" },
          "100%": { backgroundPosition: "200% 50%" },
        },
        "toast-in": {
          from: { transform: "translateY(-120%)", opacity: "0" },
          to: { transform: "translateY(0)", opacity: "1" },
        },
        "slide-in": {
          from: { transform: "translateX(40%)", opacity: "0" },
          to: { transform: "translateX(0)", opacity: "1" },
        },
        "crown-bob": {
          "0%, 100%": { transform: "translateY(0) rotate(-6deg)" },
          "50%": { transform: "translateY(-6px) rotate(6deg)" },
        },
      },
      animation: {
        "soft-pulse": "soft-pulse 2.4s ease-in-out infinite",
        "fade-in": "fade-in 320ms ease-out both",
        "pop-in": "pop-in 700ms cubic-bezier(0.2, 0.8, 0.2, 1) both",
        rise: "rise 700ms ease-out both",
        "float-slow": "float-slow 6s ease-in-out infinite",
        "grow-up": "grow-up 900ms cubic-bezier(0.2, 0.8, 0.2, 1) both",
        bump: "bump 600ms ease-out both",
        "crown-bob": "crown-bob 3s ease-in-out infinite",
        "slide-in": "slide-in 380ms cubic-bezier(0.2, 0.8, 0.2, 1) both",
        shimmer: "shimmer 3s linear infinite",
        "toast-in": "toast-in 450ms cubic-bezier(0.2, 0.8, 0.2, 1) both",
      },
    },
  },
  plugins: [],
};

export default config;
