"use client";

import { useCallback, useEffect, useState } from "react";
import { Maximize, Minimize } from "lucide-react";

type FsDoc = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => void;
};
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };

function fsElement(): Element | null {
  const d = document as FsDoc;
  return d.fullscreenElement || d.webkitFullscreenElement || null;
}

function fsSupported(): boolean {
  const d = document as FsDoc;
  return !!(d.fullscreenEnabled || d.webkitFullscreenEnabled);
}

/** Chromium antigo pode não devolver uma Promise: só trata o erro quando ela existe. */
function quiet(r: unknown): void {
  const p = r as { catch?: (f: () => void) => void } | undefined;
  if (p && typeof p.catch === "function") p.catch(() => {});
}

/** Entra/sai da tela cheia do navegador (some a barra de endereço, as abas e a barra de tarefas). */
export function toggleFullscreen(): void {
  const d = document as FsDoc;
  try {
    if (fsElement()) {
      if (d.exitFullscreen) quiet(d.exitFullscreen());
      else if (d.webkitExitFullscreen) d.webkitExitFullscreen();
      return;
    }
    const el = document.documentElement as FsEl;
    if (el.requestFullscreen) quiet(el.requestFullscreen());
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
  } catch {
    /* navegador sem suporte: ignora */
  }
}

const HIDE_AFTER_MS = 3500;

/**
 * Botão discreto de tela cheia. Aparece quando o mouse se mexe e some sozinho
 * depois de alguns segundos; também dá para usar a tecla F. Em navegadores sem
 * suporte (algumas WebViews do Fully Kiosk, que já é tela cheia) não aparece.
 */
export function FullscreenButton() {
  const [supported, setSupported] = useState(false);
  const [full, setFull] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setSupported(fsSupported());
    const sync = () => setFull(!!fsElement());
    sync();
    let timer = 0;
    const show = () => {
      setVisible(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setVisible(false), HIDE_AFTER_MS);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const t = e.target as HTMLElement | null;
        if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
        toggleFullscreen();
      }
    };
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    window.addEventListener("mousemove", show);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync);
      window.removeEventListener("mousemove", show);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const onClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    toggleFullscreen();
  }, []);

  if (!supported) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerUp={(e) => e.stopPropagation()}
      aria-label={full ? "Sair da tela cheia" : "Tela cheia"}
      title={full ? "Sair da tela cheia (F)" : "Tela cheia (F)"}
      data-tela-cheia
      className="fixed bottom-3 right-3 z-50 flex h-11 items-center rounded-full bg-surface-2 px-4 text-base font-semibold text-fg shadow-lg"
      style={{ opacity: visible ? 0.92 : 0, pointerEvents: visible ? "auto" : "none", transitionProperty: "opacity", transitionDuration: "300ms" }}
    >
      {full ? <Minimize className="mr-2 h-5 w-5" aria-hidden /> : <Maximize className="mr-2 h-5 w-5" aria-hidden />}
      {full ? "Sair da tela cheia" : "Tela cheia"}
    </button>
  );
}
