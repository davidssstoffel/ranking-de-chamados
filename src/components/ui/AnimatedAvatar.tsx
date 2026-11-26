"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { MediaFraming } from "@/domain/types";
import { framingStyle } from "@/lib/image/animated";
import { cx } from "./styles";

/**
 * Reproduz um avatar animado (imagem animada ou vídeo curto em loop) dentro
 * de um quadro (circular por padrão), com o enquadramento salvo.
 *
 * Se a reprodução falhar — formato não suportado, autoplay bloqueado pelo
 * navegador, decodificador de vídeo ocupado — mostra `fallback` (o avatar
 * estático). Ao desmontar, libera o decodificador de vídeo.
 */
export function AnimatedAvatar({
  url,
  media,
  width,
  height,
  framing,
  fallback,
  className,
  rounded = "rounded-full",
}: {
  url: string;
  media: "image" | "video";
  width: number;
  height: number;
  framing: MediaFraming;
  fallback: ReactNode;
  className?: string;
  rounded?: string;
}) {
  const [failed, setFailed] = useState(false);
  const video = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  useEffect(() => {
    const v = video.current;
    if (media !== "video" || !v) return;
    v.muted = true; // exigido para autoplay
    let alive = true;
    const p = v.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {
        if (alive) setFailed(true);
      });
    }
    // Se em 4 s não começou a tocar, usa a imagem estática.
    const t = setTimeout(() => {
      if (alive && v.readyState < 2) setFailed(true);
    }, 4000);
    return () => {
      alive = false;
      clearTimeout(t);
      try {
        v.pause();
        v.removeAttribute("src");
        v.load(); // libera o decodificador de vídeo do Android
      } catch {
        /* ignora */
      }
    };
  }, [media, url]);

  if (failed) return <>{fallback}</>;
  const style = { position: "absolute" as const, maxWidth: "none", ...framingStyle(width, height, framing) };

  return (
    <div className={cx("relative overflow-hidden", rounded, className)} data-animated-avatar={media}>
      {media === "video" ? (
        <video
          ref={video}
          src={url}
          muted
          autoPlay
          loop
          playsInline
          preload="auto"
          disablePictureInPicture
          onError={() => setFailed(true)}
          style={style}
        />
      ) : (
        <img src={url} alt="" onError={() => setFailed(true)} style={style} draggable={false} />
      )}
    </div>
  );
}
