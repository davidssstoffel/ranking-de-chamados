import type { AppSettings } from "@/domain/types";

/** Fuso padrão. Pode ser sobrescrito por NEXT_PUBLIC_DEFAULT_TIMEZONE. */
export const DEFAULT_TIME_ZONE =
  process.env.NEXT_PUBLIC_DEFAULT_TIMEZONE || "America/Sao_Paulo";

export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "Smart Wall Calendar";

/** Regras fixas da comemoração de aniversário (especificação, seção 8). */
export const CELEBRATION_RULES = {
  /** Duração de cada janela, em minutos, a partir da hora cheia. */
  durationMinutes: 5,
  /** Repetição: a cada hora cheia (HH:00) durante o dia do aniversário. */
  repeatEveryMinutes: 60,
} as const;

/** Limites de imagem para avatares. */
export const AVATAR_LIMITS = {
  /** Arquivo original aceito (antes de otimizar). */
  maxInputBytes: 15 * 1024 * 1024,
  /** Avatar final: quadrado de 512 px — nítido em tela cheia no SM-T560. */
  outputSizePx: 512,
  /** Foto de referência: maior lado reduzido para 512 px. */
  referenceMaxPx: 512,
  quality: 0.88,
  acceptedMimeTypes: ["image/png", "image/jpeg", "image/webp"] as const,
} as const;

/** Avatares animados (guardados como o arquivo original, sem recompressão). */
export const ANIMATED_LIMITS = {
  /** Acima disso, recusa (cota do navegador e memória do tablet). */
  maxBytes: 8 * 1024 * 1024,
  /** Acima disso, aceita mas avisa que pode pesar no SM-T560. */
  warnBytes: 3 * 1024 * 1024,
  /** Lado mínimo para não ficar borrado em tela cheia. */
  minSidePx: 256,
  /** Duração máxima recomendada de vídeo (s). */
  maxVideoSeconds: 15,
  imageMimeTypes: ["image/gif", "image/webp", "image/png", "image/apng"] as const,
  videoMimeTypes: ["video/mp4", "video/webm"] as const,
} as const;

export function createDefaultSettings(nowIso: string): AppSettings {
  return {
    id: "app",
    timeZone: DEFAULT_TIME_ZONE,
    theme: "dark",
    reducedMotion: false,
    celebrationStartHour: 0,
    celebrationEndHour: 23,
    updatedAt: nowIso,
  };
}

/** Ranking de chamados: padrão ao abrir pela primeira vez. */
export function createDefaultRankingSettings(nowIso: string): import("@/domain/types").RankingSettings {
  return {
    id: "ranking-settings",
    title: "Ranking de chamados",
    congratsHour: 17,
    updatedAt: nowIso,
  };
}
