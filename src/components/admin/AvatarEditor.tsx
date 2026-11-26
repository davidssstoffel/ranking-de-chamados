"use client";

import { useEffect, useRef } from "react";
import { Crosshair, RotateCw, ZoomIn, ZoomOut } from "lucide-react";
import { clampCrop, drawCrop, type CropState } from "@/lib/image/avatar";
import { Button } from "@/components/ui/Button";

const PREVIEW = 280;

/**
 * Ajuste de enquadramento: arrastar para mover, controle deslizante para
 * zoom, botão para girar. A prévia já é desenhada no formato final (circular
 * no painel), então o que se vê aqui é o que aparece na comemoração.
 */
export function AvatarEditor({
  image,
  crop,
  onChange,
}: {
  image: HTMLImageElement;
  crop: CropState;
  onChange: (c: CropState) => void;
}) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; start: CropState } | null>(null);

  useEffect(() => {
    if (canvas.current) drawCrop(canvas.current, image, crop, PREVIEW);
  }, [image, crop]);

  const set = (patch: Partial<CropState>) => onChange(clampCrop({ ...crop, ...patch }, image));

  return (
    <div className="flex flex-col items-center sm:flex-row sm:items-start">
      <div className="relative flex-none">
        <canvas
          ref={canvas}
          width={PREVIEW}
          height={PREVIEW}
          className="cursor-move rounded-2xl bg-surface-2"
          style={{ width: PREVIEW, height: PREVIEW, touchAction: "none" }}
          onPointerDown={(e) => {
            (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
            drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: crop };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || d.id !== e.pointerId) return;
            onChange(
              clampCrop(
                { ...d.start, x: d.start.x + (e.clientX - d.x) / PREVIEW, y: d.start.y + (e.clientY - d.y) / PREVIEW },
                image,
              ),
            );
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          aria-label="Prévia do avatar. Arraste para ajustar o enquadramento."
        />
        {/* Guia circular: mostra a área que aparece no painel. */}
        <div
          className="pointer-events-none absolute left-0 top-0 rounded-2xl"
          style={{
            width: PREVIEW,
            height: PREVIEW,
            background: "radial-gradient(circle at center, transparent 69%, rgba(0,0,0,0.45) 70.5%)",
          }}
        />
      </div>
      <div className="mt-4 w-full sm:ml-5 sm:mt-0">
        <label className="block text-sm font-medium text-muted" htmlFor="avatar-zoom">
          Zoom
        </label>
        <div className="flex items-center">
          <ZoomOut className="mr-2 h-5 w-5 flex-none text-muted" aria-hidden />
          <input
            id="avatar-zoom"
            type="range"
            min={1}
            max={4}
            step={0.01}
            value={crop.zoom}
            onChange={(e) => set({ zoom: parseFloat(e.target.value) })}
            className="h-11 w-full"
          />
          <ZoomIn className="ml-2 h-5 w-5 flex-none text-muted" aria-hidden />
        </div>
        <div className="mt-3 flex flex-wrap">
          <Button
            size="sm"
            className="mb-2 mr-2"
            icon={<RotateCw className="h-4 w-4" />}
            onClick={() => set({ rotation: (((crop.rotation + 90) % 360) as CropState["rotation"]), x: 0, y: 0 })}
          >
            Girar
          </Button>
          <Button size="sm" className="mb-2" icon={<Crosshair className="h-4 w-4" />} onClick={() => set({ x: 0, y: 0, zoom: 1 })}>
            Centralizar
          </Button>
        </div>
        <p className="mt-2 text-sm text-muted">
          Arraste a imagem para enquadrar o rosto. A área fora do círculo não aparece no painel. A imagem será salva em
          512 × 512 px, somente neste aparelho.
        </p>
      </div>
    </div>
  );
}
