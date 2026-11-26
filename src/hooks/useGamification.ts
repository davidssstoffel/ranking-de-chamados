"use client";

import { useMemo } from "react";
import { computeGamification, type GamificationResult } from "@/engines/gamification";
import type { RankingData } from "./useRankingData";

/** Conquistas calculadas a partir dos dados (recalcula quando os dados ou o minuto mudam). */
export function useGamification(data: RankingData | null, now: number): GamificationResult | null {
  const minute = Math.floor(now / 60000);
  return useMemo(() => {
    if (!data) return null;
    try {
      return computeGamification({
        participants: data.participants,
        entries: data.entries,
        settings: data.game,
        absences: data.absences,
        audit: data.audit,
        now: minute * 60000 + 59999,
        timeZone: data.timeZone,
      });
    } catch (e) {
      console.error("[gamificação]", e);
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, minute]);
}
