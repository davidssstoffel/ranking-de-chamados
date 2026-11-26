"use client";

import { memo } from "react";
import type { AchievementDef, Rarity } from "@/domain/types";
import { RARITY_COLOR } from "@/config/gamification";
import { emojiSupported } from "@/lib/compat/emoji";

const MYTHIC_GRADIENT = "linear-gradient(90deg, #f472b6, #a78bfa, #60a5fa, #34d399, #fbbf24, #f472b6)";

/**
 * Ícone de conquista: emoji num círculo com a cor da raridade.
 * Rara+: brilho; lendária: dourado com brilho forte; mítica: borda em degradê animado.
 * Bloqueada: escurecida com cadeado. Sem suporte ao emoji: mostra a inicial.
 */
function AchievementIconImpl({
  def,
  icon,
  rarity,
  size = 40,
  locked,
  inactive,
  count,
  title,
}: {
  def?: AchievementDef;
  icon?: string;
  rarity?: Rarity;
  size?: number;
  locked?: boolean;
  inactive?: boolean;
  count?: number;
  title?: string;
}) {
  const r = rarity || (def ? def.rarity : "comum");
  const color = RARITY_COLOR[r];
  const glyph = icon || (def ? def.icon : "★");
  const ok = emojiSupported(glyph);
  const border = Math.max(2, Math.round(size / 14));
  const glow = !locked && (r === "rara" || r === "epica" || r === "lendaria" || r === "mitica");
  const outer: React.CSSProperties = {
    width: size,
    height: size,
    padding: border,
    borderRadius: "50%",
    background: r === "mitica" && !locked ? MYTHIC_GRADIENT : color,
    backgroundSize: r === "mitica" ? "200% 100%" : undefined,
    boxShadow: glow ? "0 0 " + Math.round(size / (r === "lendaria" || r === "mitica" ? 3 : 5)) + "px " + color + (r === "rara" ? "66" : "aa") : undefined,
    opacity: locked ? 0.35 : inactive ? 0.55 : 1,
    filter: locked ? "grayscale(1)" : undefined,
    flex: "none",
    position: "relative",
    display: "inline-block",
    boxSizing: "border-box",
    verticalAlign: "middle",
  };
  return (
    <span className={r === "mitica" && !locked ? "animate-shimmer" : undefined} style={outer} title={title || (def ? def.name : undefined)} role="img" aria-label={(def ? def.name : "Conquista") + (locked ? " (bloqueada)" : "")}>
      <span
        className="flex h-full w-full items-center justify-center rounded-full"
        style={{ backgroundColor: "rgb(var(--surface-2))", fontSize: Math.round(size * 0.52), lineHeight: 1 }}
      >
        {ok ? glyph : <b style={{ color, fontSize: Math.round(size * 0.42) }}>{(def ? def.name : "?").charAt(0)}</b>}
      </span>
      {locked && (
        <span className="absolute flex items-center justify-center rounded-full bg-bg" style={{ right: -2, bottom: -2, width: size * 0.42, height: size * 0.42, fontSize: size * 0.24 }}>
          🔒
        </span>
      )}
      {!locked && count !== undefined && count > 1 && (
        <span
          className="tabular absolute flex items-center justify-center rounded-full font-bold text-bg"
          style={{ right: -4, bottom: -4, minWidth: size * 0.46, height: size * 0.46, fontSize: Math.max(10, size * 0.26), backgroundColor: color, padding: "0 3px" }}
        >
          {count}
        </span>
      )}
    </span>
  );
}

export const AchievementIcon = memo(AchievementIconImpl);
