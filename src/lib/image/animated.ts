/**
 * Avatares animados (3D pré-renderizado): WebP animado, GIF, APNG, MP4 ou WebM.
 *
 * Por que não 3D em tempo real?  WebGL/Three.js no SM-T560 (1,5 GB, GPU antiga)
 * travaria o painel e a especificação proíbe. Uma animação já renderizada tem
 * a mesma aparência 3D e o tablet só a reproduz.
 *
 * O arquivo original é guardado INTACTO (recomprimir no canvas perderia a
 * animação). O enquadramento é aplicado na exibição, via CSS. Do primeiro
 * quadro gera-se um avatar estático (512 px) usado nas listas e no painel,
 * para que a animação só rode durante a comemoração.
 */

import type { MediaFraming, StoredMime } from "@/domain/types";
import { ANIMATED_LIMITS } from "@/config/defaults";

export type MediaKind = "image" | "video";

export interface MediaCheck {
  media: MediaKind;
  animated: boolean;
  mimeType: StoredMime;
  warning?: string;
}

async function head(blob: Blob, bytes: number): Promise<Uint8Array> {
  const part = blob.slice(0, Math.min(bytes, blob.size));
  if (typeof part.arrayBuffer === "function") return new Uint8Array(await part.arrayBuffer());
  // Chromium < 76: Blob#arrayBuffer não existe.
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(part);
  });
}

function ascii(b: Uint8Array, start: number, len: number): string {
  let s = "";
  for (let i = start; i < start + len && i < b.length; i++) s += String.fromCharCode(b[i]!);
  return s;
}

function indexOfAscii(b: Uint8Array, text: string, limit = b.length): number {
  outer: for (let i = 0; i <= Math.min(limit, b.length) - text.length; i++) {
    for (let j = 0; j < text.length; j++) if (b[i + j] !== text.charCodeAt(j)) continue outer;
    return i;
  }
  return -1;
}

/**
 * Detecta se a imagem tem mais de um quadro, lendo só o cabeçalho:
 *  - WebP: chunk VP8X com o bit de animação (ou chunk ANIM);
 *  - PNG: chunk acTL antes do primeiro IDAT (APNG);
 *  - GIF: mais de um bloco de imagem (0x2C) — varre o arquivo.
 */
export async function isAnimatedImage(blob: Blob): Promise<boolean> {
  const b = await head(blob, ascii(await head(blob, 4), 0, 3) === "GIF" ? blob.size : 4096);
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") {
    if (ascii(b, 12, 4) === "VP8X") return ((b[20] ?? 0) & 0x02) !== 0;
    return indexOfAscii(b, "ANIM", 200) >= 0;
  }
  if (b[0] === 0x89 && ascii(b, 1, 3) === "PNG") {
    const actl = indexOfAscii(b, "acTL");
    const idat = indexOfAscii(b, "IDAT");
    return actl >= 0 && (idat < 0 || actl < idat);
  }
  if (ascii(b, 0, 3) === "GIF") {
    // Conta descritores de imagem após extensões de controle gráfico (0x21 0xF9).
    let frames = 0;
    for (let i = 0; i < b.length - 2; i++) {
      if (b[i] === 0x21 && b[i + 1] === 0xf9 && b[i + 2] === 0x04) {
        frames++;
        if (frames > 1) return true;
        i += 7;
      }
    }
    return false;
  }
  return false;
}

/** Classifica o arquivo enviado. Lança Error com mensagem em português. */
export async function checkMedia(file: File): Promise<MediaCheck> {
  const type = (file.type || "").toLowerCase();
  const isVideo = (ANIMATED_LIMITS.videoMimeTypes as readonly string[]).indexOf(type) >= 0;
  const isImage = (ANIMATED_LIMITS.imageMimeTypes as readonly string[]).indexOf(type) >= 0 || type === "image/jpeg";
  if (!isVideo && !isImage) throw new Error("Formato não aceito. Use PNG, JPG, WebP, GIF ou vídeo MP4/WebM.");
  if (file.size === 0) throw new Error("Arquivo vazio.");

  if (isVideo) {
    if (file.size > ANIMATED_LIMITS.maxBytes) throw new Error("Vídeo muito grande (máximo 8 MB). Reduza para 512 px e poucos segundos.");
    return {
      media: "video",
      animated: true,
      mimeType: type as StoredMime,
      warning: file.size > ANIMATED_LIMITS.warnBytes ? "Arquivo grande: pode deixar o tablet lento." : undefined,
    };
  }
  const animated = type !== "image/jpeg" && (await isAnimatedImage(file));
  if (animated && file.size > ANIMATED_LIMITS.maxBytes) {
    throw new Error("Animação muito grande (máximo 8 MB). Prefira WebP animado ou MP4 em 512 px.");
  }
  return {
    media: "image",
    animated,
    mimeType: (type === "image/png" && animated ? "image/apng" : type) as StoredMime,
    warning:
      animated && file.size > ANIMATED_LIMITS.warnBytes
        ? "Arquivo grande: pode deixar o tablet lento. Prefira MP4 ou WebP animado."
        : animated && type === "image/gif"
          ? "GIF funciona, mas é pesado e tem poucas cores. WebP animado ou MP4 ficam mais bonitos e leves."
          : undefined,
  };
}

/** Carrega um vídeo e posiciona no primeiro quadro útil (para gerar o estático). */
export function loadVideo(blob: Blob): Promise<{ video: HTMLVideoElement; url: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    let done = false;
    const fail = (msg: string) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      reject(new Error(msg));
    };
    const timer = setTimeout(
      () => fail("O vídeo demorou demais para abrir. Tente um MP4 (H.264) menor."),
      10000,
    );
    video.onerror = () =>
      fail("Este navegador não consegue reproduzir o vídeo. Use MP4 (H.264) ou WebP animado.");
    video.onloadedmetadata = () => {
      if (!video.videoWidth || !video.videoHeight) return fail("Vídeo sem imagem.");
      if (video.duration > ANIMATED_LIMITS.maxVideoSeconds + 0.5) {
        return fail("Vídeo longo demais (máximo " + ANIMATED_LIMITS.maxVideoSeconds + " s). Uma animação curta em loop fica melhor.");
      }
      try {
        video.currentTime = Math.min(0.1, video.duration / 2);
      } catch {
        /* alguns navegadores já estão no quadro 0 */
      }
    };
    video.onseeked = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ video, url });
    };
    video.src = url;
  });
}

export function sizeTooSmall(w: number, h: number): boolean {
  return Math.min(w, h) < ANIMATED_LIMITS.minSidePx;
}

/**
 * Posição/tamanho (em % do quadro) para exibir a mídia com o enquadramento
 * escolhido — mesmo cálculo do recorte estático (cobre o quadrado, zoom, deslocamento).
 */
export function framingStyle(width: number, height: number, f: MediaFraming): {
  width: string;
  height: string;
  left: string;
  top: string;
} {
  const cover = Math.max(1 / width, 1 / height);
  const w = width * cover * f.zoom;
  const h = height * cover * f.zoom;
  return {
    width: w * 100 + "%",
    height: h * 100 + "%",
    left: ((1 - w) / 2 + f.x) * 100 + "%",
    top: ((1 - h) / 2 + f.y) * 100 + "%",
  };
}
