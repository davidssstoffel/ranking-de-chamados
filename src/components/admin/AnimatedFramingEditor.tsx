"use client";

import { useRef } from "react";
import { Crosshair, ZoomIn, ZoomOut } from "lucide-react";
import type { MediaFraming } from "@/domain/types";
import { AnimatedAvatar } from "@/components/ui/AnimatedAvatar";
import { Button } from "@/components/ui/Button";

const PREVIEW = 280;

function clamp(f: MediaFraming, width: number, height: number): MediaFraming {
  const zoom = Math.min(4, Math.max(1, f.zoom));
  const cover = Math.max(1 / width, 1 / height);
  const maxX = Math.max(0, (width * cover * zoom - 1) / 2);
  const maxY = Math.max(0, (height * cover * zoom - 1) / 2);
  return { zoom, x: Math.min(maxX, Math.max(-maxX, f.x)), y: Math.min(maxY, Math.max(-maxY, f.y)) };
}

/**
 * Enquadramento do avatar animado com a animação rodando na prévia.
 * O arquivo não é alterado: zoom e posição são aplicados na exibição.
 */
export function AnimatedFramingEditor({
  url,
  media,
  width,
  height,
  framing,
  onChange,
  sizeLabel,
}: {
  url: string;
  media: "image" | "video";
  width: number;
  height: number;
  framing: MediaFraming;
  onChange: (f: MediaFraming) => void;
  sizeLabel: string;
}) {
  const drag = useRef<{ id: number; x: number; y: number; start: MediaFraming } | null>(null);
  const set = (patch: Partial<MediaFraming>) => onChange(clamp({ ...framing, ...patch }, width, height));

  return (
    <div className="flex flex-col items-center sm:flex-row sm:items-start">
      <div
        className="relative flex-none cursor-move overflow-hidden rounded-2xl bg-surface-2"
        style={{ width: PREVIEW, height: PREVIEW, touchAction: "none" }}
        onPointerDown={(e) => {
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: framing };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          onChange(clamp({ ...d.start, x: d.start.x + (e.clientX - d.x) / PREVIEW, y: d.start.y + (e.clientY - d.y) / PREVIEW }, width, height));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        aria-label="Prévia do avatar animado. Arraste para ajustar o enquadramento."
      >
        <AnimatedAvatar
          url={url}
          media={media}
          width={width}
          height={height}
          framing={framing}
          rounded="rounded-2xl"
          className="pointer-events-none h-full w-full"
          fallback={<div className="flex h-full items-center justify-center p-4 text-center text-sm text-alert-15">Não foi possível reproduzir esta animação aqui.</div>}
        />
        <div
          className="pointer-events-none absolute left-0 top-0 h-full w-full"
          style={{ background: "radial-gradient(circle at center, transparent 69%, rgba(0,0,0,0.45) 70.5%)" }}
        />
      </div>
      <div className="mt-4 w-full sm:ml-5 sm:mt-0">
        <div className="mb-3 inline-flex items-center rounded-full bg-cat-evento/15 px-3 py-1 text-sm font-semibold text-cat-evento">
          Avatar animado · {media === "video" ? "vídeo" : "imagem animada"} · {width}×{height} · {sizeLabel}
        </div>
        <label className="block text-sm font-medium text-muted" htmlFor="anim-zoom">
          Zoom
        </label>
        <div className="flex items-center">
          <ZoomOut className="mr-2 h-5 w-5 flex-none text-muted" aria-hidden />
          <input
            id="anim-zoom"
            type="range"
            min={1}
            max={4}
            step={0.01}
            value={framing.zoom}
            onChange={(e) => set({ zoom: parseFloat(e.target.value) })}
            className="h-11 w-full"
          />
          <ZoomIn className="ml-2 h-5 w-5 flex-none text-muted" aria-hidden />
        </div>
        <Button size="sm" className="mt-3" icon={<Crosshair className="h-4 w-4" />} onClick={() => set({ x: 0, y: 0, zoom: 1 })}>
          Centralizar
        </Button>
        <p className="mt-3 text-sm text-muted">
          A animação aparece só na tela de comemoração. Nas listas e no painel, aparece o primeiro quadro, que é gerado
          automaticamente. O arquivo é guardado como enviado, somente neste aparelho.
        </p>
      </div>
    </div>
  );
}
