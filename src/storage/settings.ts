/**
 * Leitura e gravação das configurações com valores padrão.
 * Campos ausentes (ex.: configuração salva por uma versão antiga do app)
 * são completados com o padrão, sem perder o que já foi definido.
 */

import type { AppSettings } from "@/domain/types";
import { createDefaultSettings } from "@/config/defaults";
import type { DataStore } from "./types";

export async function loadSettings(store: DataStore, nowIso: string): Promise<AppSettings> {
  const defaults = createDefaultSettings(nowIso);
  const saved = await store.settings.get();
  if (!saved) return defaults;
  // Mantém só os campos atuais (versões antigas guardavam clima, rodapé etc.).
  return {
    ...defaults,
    timeZone: saved.timeZone || defaults.timeZone,
    theme: saved.theme === "light" ? "light" : "dark",
    reducedMotion: !!saved.reducedMotion,
    celebrationStartHour: typeof saved.celebrationStartHour === "number" ? saved.celebrationStartHour : defaults.celebrationStartHour,
    celebrationEndHour: typeof saved.celebrationEndHour === "number" ? saved.celebrationEndHour : defaults.celebrationEndHour,
    updatedAt: saved.updatedAt || defaults.updatedAt,
    id: "app",
  };
}

/** Espelha tema e "reduzir animações" no localStorage para o script de boot
 *  aplicar antes da primeira pintura (evita piscar o tema errado). */
export function applyAppearance(settings: Pick<AppSettings, "theme" | "reducedMotion">): void {
  if (typeof document === "undefined") return;
  const html = document.documentElement;
  html.setAttribute("data-theme", settings.theme);
  if (settings.reducedMotion) html.setAttribute("data-reduced-motion", "true");
  else html.removeAttribute("data-reduced-motion");
  try {
    window.localStorage.setItem("swc-theme", settings.theme);
    window.localStorage.setItem("swc-reduced-motion", settings.reducedMotion ? "1" : "0");
  } catch {
    /* ignora */
  }
}
