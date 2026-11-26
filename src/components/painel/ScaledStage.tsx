"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Tamanho para o qual o painel foi desenhado (tablet SM-T560). */
export const DESIGN_W = 1280;
export const DESIGN_H = 800;

function readViewport(): { w: number; h: number } {
  if (typeof window === "undefined") return { w: DESIGN_W, h: DESIGN_H };
  return { w: window.innerWidth || DESIGN_W, h: window.innerHeight || DESIGN_H };
}

/**
 * Faz o painel acompanhar o tamanho da janela, ocupando todo o espaço.
 *
 * O conteúdo é desenhado em "pixels de 1280×800" e ampliado/reduzido por igual
 * (`transform: scale`), então textos, fotos e pódio mantêm a proporção. Para
 * não sobrar faixa quando a janela tem outro formato (ex.: 16:9), a área
 * interna ganha a largura ou a altura que faltar, e o layout (grid/flex)
 * distribui o espaço extra.
 *
 * Usa só o evento `resize` (sem ResizeObserver) para funcionar no Chromium 66.
 */
export function ScaledStage({ children }: { children: ReactNode }) {
  const [vp, setVp] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setVp(readViewport()));
    };
    setVp(readViewport());
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    document.addEventListener("fullscreenchange", update);
    document.addEventListener("webkitfullscreenchange", update);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      document.removeEventListener("fullscreenchange", update);
      document.removeEventListener("webkitfullscreenchange", update);
    };
  }, []);

  const w = vp ? vp.w : DESIGN_W;
  const h = vp ? vp.h : DESIGN_H;
  const scale = Math.min(w / DESIGN_W, h / DESIGN_H) || 1;

  return (
    <div className="fixed bottom-0 left-0 right-0 top-0 overflow-hidden bg-bg" data-palco>
      <div
        className="absolute left-0 top-0 overflow-hidden"
        style={{
          width: w / scale,
          height: h / scale,
          transform: scale === 1 ? undefined : "scale(" + scale + ")",
          transformOrigin: "0 0",
          // Antes de medir a janela, fica invisível (evita um "pulo" na primeira pintura).
          visibility: vp ? "visible" : "hidden",
        }}
        data-escala={scale.toFixed(3)}
      >
        {children}
      </div>
    </div>
  );
}
