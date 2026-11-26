/**
 * Processamento de imagens de avatar no próprio navegador (Canvas 2D).
 *
 * - Aceita PNG, JPG e WebP (até 15 MB).
 * - Avatar: recorte quadrado com zoom/arraste/rotação → 512×512 px.
 * - Foto de referência: reduzida para no máximo 512 px no maior lado.
 * - Saída em WebP quando o navegador sabe gerar (mantém transparência e é
 *   leve); senão PNG. Tamanho típico: 30–120 KB.
 *
 * Nada sai do aparelho: os Blobs vão direto para o IndexedDB.
 * Usa só APIs presentes no Chromium 66 (canvas.toBlob, Image, Object URLs).
 */

import { AVATAR_LIMITS } from "@/config/defaults";

export type OutputMime = "image/webp" | "image/png" | "image/jpeg";

export interface CropState {
  /** 1 = imagem cobre o quadrado exatamente; até 4. */
  zoom: number;
  /** Deslocamento do centro, em frações do lado do quadrado. */
  x: number;
  y: number;
  /** Rotação em graus (múltiplos de 90). */
  rotation: 0 | 90 | 180 | 270;
}

export const INITIAL_CROP: CropState = { zoom: 1, x: 0, y: 0, rotation: 0 };

export interface ProcessedImage {
  blob: Blob;
  mimeType: OutputMime;
  width: number;
  height: number;
}

export function validateImageFile(file: File): string | null {
  if ((AVATAR_LIMITS.acceptedMimeTypes as readonly string[]).indexOf(file.type) < 0) {
    return "Formato não aceito. Use PNG, JPG ou WebP.";
  }
  if (file.size > AVATAR_LIMITS.maxInputBytes) {
    return "Arquivo muito grande (máximo 15 MB).";
  }
  if (file.size === 0) return "Arquivo vazio.";
  return null;
}

export function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Não foi possível ler a imagem. O arquivo pode estar corrompido."));
    };
    img.src = url;
  });
}

let webpSupport: boolean | null = null;
/** Detecta se o canvas consegue gerar WebP (Chromium sim; alguns WebViews não). */
export function canEncodeWebp(): boolean {
  if (webpSupport !== null) return webpSupport;
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    webpSupport = c.toDataURL("image/webp").indexOf("data:image/webp") === 0;
  } catch {
    webpSupport = false;
  }
  return webpSupport;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: OutputMime, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob === "function") {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Falha ao gerar a imagem."))), type, quality);
      return;
    }
    // Fallback para WebViews sem toBlob.
    try {
      const data = canvas.toDataURL(type, quality);
      const bin = atob(data.split(",")[1] ?? "");
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      resolve(new Blob([bytes], { type }));
    } catch (e) {
      reject(e);
    }
  });
}

/** Imagem ou quadro de vídeo, com tamanho natural explícito. */
export type Drawable = HTMLImageElement | HTMLVideoElement;

export function naturalSize(src: Drawable): { w: number; h: number } {
  if (src instanceof HTMLVideoElement) return { w: src.videoWidth, h: src.videoHeight };
  return { w: src.naturalWidth || src.width, h: src.naturalHeight || src.height };
}

/** Dimensões da imagem depois da rotação. */
function rotatedSize(img: Drawable, rotation: number): { w: number; h: number } {
  const { w, h } = naturalSize(img);
  return rotation === 90 || rotation === 270 ? { w: h, h: w } : { w, h };
}

/** Impede que o recorte mostre áreas vazias fora da imagem. */
export function clampCrop(crop: CropState, img: Drawable): CropState {
  const { w, h } = rotatedSize(img, crop.rotation);
  const zoom = Math.min(4, Math.max(1, crop.zoom));
  const cover = Math.max(1 / w, 1 / h); // escala p/ lado 1
  const drawW = w * cover * zoom;
  const drawH = h * cover * zoom;
  const maxX = Math.max(0, (drawW - 1) / 2);
  const maxY = Math.max(0, (drawH - 1) / 2);
  return {
    zoom,
    rotation: crop.rotation,
    x: Math.min(maxX, Math.max(-maxX, crop.x)),
    y: Math.min(maxY, Math.max(-maxY, crop.y)),
  };
}

/** Desenha o recorte num canvas quadrado de `size` px. */
export function drawCrop(canvas: HTMLCanvasElement, img: Drawable, crop: CropState, size: number): void {
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponível neste navegador.");
  ctx.clearRect(0, 0, size, size);
  const { w: iw, h: ih } = naturalSize(img);
  const { w, h } = rotatedSize(img, crop.rotation);
  const scale = Math.max(size / w, size / h) * crop.zoom;
  (ctx as CanvasRenderingContext2D & { imageSmoothingQuality?: string }).imageSmoothingQuality = "high";
  ctx.save();
  ctx.translate(size / 2 + crop.x * size, size / 2 + crop.y * size);
  ctx.rotate((crop.rotation * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih);
  ctx.restore();
}

export async function makeAvatar(img: Drawable, crop: CropState): Promise<ProcessedImage> {
  const size = AVATAR_LIMITS.outputSizePx;
  const canvas = document.createElement("canvas");
  drawCrop(canvas, img, clampCrop(crop, img), size);
  const mimeType: OutputMime = canEncodeWebp() ? "image/webp" : "image/png";
  const blob = await canvasToBlob(canvas, mimeType, AVATAR_LIMITS.quality);
  canvas.width = canvas.height = 0; // libera memória da GPU no WebView
  return { blob, mimeType, width: size, height: size };
}

export async function makeReference(img: HTMLImageElement, rotation: CropState["rotation"]): Promise<ProcessedImage> {
  const { w, h } = rotatedSize(img, rotation);
  const max = AVATAR_LIMITS.referenceMaxPx;
  const scale = Math.min(1, max / Math.max(w, h));
  const outW = Math.round(w * scale);
  const outH = Math.round(h * scale);
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponível neste navegador.");
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih);
  const mimeType: OutputMime = canEncodeWebp() ? "image/webp" : "image/jpeg";
  const blob = await canvasToBlob(canvas, mimeType, 0.82);
  canvas.width = canvas.height = 0;
  return { blob, mimeType, width: outW, height: outH };
}

export function formatBytes(n: number): string {
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return Math.round(n / 1024) + " KB";
  return (n / 1024 / 1024).toFixed(1).replace(".", ",") + " MB";
}

/**
 * Foto recortada (PNG/WebP SEM fundo) para o pódio do ranking.
 * - Mantém a transparência e a proporção original (não recorta em círculo).
 * - Corta as sobras transparentes em volta, para a pessoa ocupar a área toda.
 * - Reduz para no máximo 640 px no maior lado.
 * `transparent` = a imagem tinha mesmo áreas transparentes (senão é uma foto com fundo).
 */
export async function makeCutout(img: HTMLImageElement): Promise<ProcessedImage & { transparent: boolean }> {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  // 1) Lê os pixels numa versão reduzida (máx. 1024) para achar a área ocupada.
  const probeScale = Math.min(1, 1024 / Math.max(iw, ih));
  const pw = Math.max(1, Math.round(iw * probeScale));
  const ph = Math.max(1, Math.round(ih * probeScale));
  const probe = document.createElement("canvas");
  probe.width = pw;
  probe.height = ph;
  const pctx = probe.getContext("2d");
  if (!pctx) throw new Error("Canvas 2D indisponível neste navegador.");
  pctx.drawImage(img, 0, 0, pw, ph);
  const data = pctx.getImageData(0, 0, pw, ph).data;
  let minX = pw, minY = ph, maxX = -1, maxY = -1, clear = 0;
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      const a = data[(y * pw + x) * 4 + 3]!;
      if (a < 250) clear++;
      if (a > 12) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  probe.width = probe.height = 0;
  const transparent = clear > pw * ph * 0.02;
  if (maxX < 0) throw new Error("A imagem está toda transparente.");
  // 2) Recorta a área ocupada (com 2% de folga) e reduz.
  const pad = Math.round(Math.max(pw, ph) * 0.02);
  const sx = Math.max(0, minX - pad) / probeScale;
  const sy = Math.max(0, minY - pad) / probeScale;
  const sw = (Math.min(pw - 1, maxX + pad) - Math.max(0, minX - pad) + 1) / probeScale;
  const sh = (Math.min(ph - 1, maxY + pad) - Math.max(0, minY - pad) + 1) / probeScale;
  const scale = Math.min(1, 640 / Math.max(sw, sh));
  const outW = Math.max(1, Math.round(sw * scale));
  const outH = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponível neste navegador.");
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
  // WebP mantém transparência e é leve; senão PNG (também transparente).
  const mimeType: OutputMime = canEncodeWebp() ? "image/webp" : "image/png";
  const blob = await canvasToBlob(canvas, mimeType, 0.9);
  canvas.width = canvas.height = 0;
  return { blob, mimeType, width: outW, height: outH, transparent };
}
