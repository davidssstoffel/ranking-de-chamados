"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Absence, Collaborator, GamificationAudit, GamificationSettings, RankingEntry, RankingParticipant, RankingSettings } from "@/domain/types";
import { createDefaultGamificationSettings } from "@/config/gamification";
import { createDefaultRankingSettings } from "@/config/defaults";
import { seedRankingDemo } from "@/demo/ranking-data";
import { createLocalDataStore, getStorage } from "@/storage";
import { MemoryDriver } from "@/storage/drivers/memory-driver";
import { onDataChanged } from "@/storage/events";
import { applyAppearance, loadSettings } from "@/storage/settings";
import type { DataStore } from "@/storage/types";
import { now as clockNow, setTimeOffset } from "@/lib/time/clock";

export interface RankingData {
  participants: RankingParticipant[];
  entries: RankingEntry[];
  settings: RankingSettings;
  game: GamificationSettings;
  absences: Absence[];
  audit: GamificationAudit[];
  collaborators: Collaborator[];
  timeZone: string;
  reducedMotion: boolean;
  demo: boolean;
}

/** `?demo=1` usa dados fictícios; `?agora=2026-11-27T18:00` simula outro horário (para conferir a tela de sexta). */
function demoParams(): { demo: boolean; agora: number | null } {
  if (typeof window === "undefined") return { demo: false, agora: null };
  const q = new URLSearchParams(window.location.search);
  const demo = q.get("demo") === "1";
  const raw = q.get("agora");
  const agora = raw ? Date.parse(raw.length === 16 ? raw + ":00-03:00" : raw) : NaN;
  return { demo, agora: isNaN(agora) ? null : agora };
}

/** Avatar a mostrar: o do colaborador ligado ou o próprio. */
export function participantAvatarId(p: RankingParticipant, collaborators: Collaborator[]): string | undefined {
  if (p.collaboratorId) {
    const c = collaborators.find((x) => x.id === p.collaboratorId);
    if (c && c.avatarId) return c.avatarId;
  }
  return p.avatarId;
}

export function useRankingData(enabled = true): RankingData | null {
  const [data, setData] = useState<RankingData | null>(null);
  const demoStore = useRef<DataStore | null>(null);
  const loading = useRef(false);

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      const { demo, agora } = demoParams();
      if (agora !== null) setTimeOffset(agora - Date.now());
      let store: DataStore;
      if (demo) {
        if (!demoStore.current) {
          demoStore.current = createLocalDataStore(new MemoryDriver());
          await seedRankingDemo(demoStore.current, clockNow(), "America/Sao_Paulo");
        }
        store = demoStore.current;
      } else {
        store = (await getStorage()).store;
      }
      const iso = new Date(clockNow()).toISOString();
      const [participants, entries, rs, game, absences, audit, collaborators, settings] = await Promise.all([
        store.rankingParticipants.list(),
        store.rankingEntries.list(),
        store.rankingSettings.get(),
        store.gamificationSettings.get(),
        store.absences.list(),
        store.gamificationAudit.list(),
        demo ? Promise.resolve([] as Collaborator[]) : store.collaborators.list(),
        demo ? Promise.resolve(null) : loadSettings(store, iso),
      ]);
      if (settings) applyAppearance(settings);
      setData({
        participants: participants.sort((a, b) => a.sortOrder - b.sortOrder),
        entries,
        settings: rs ?? createDefaultRankingSettings(iso),
        game: game ?? createDefaultGamificationSettings(iso),
        absences,
        audit,
        collaborators,
        timeZone: settings ? settings.timeZone : "America/Sao_Paulo",
        reducedMotion: settings ? settings.reducedMotion : false,
        demo,
      });
    } catch {
      /* mantém o que já estava na tela */
    } finally {
      loading.current = false;
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    load();
    const off = onDataChanged(load);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(load, 60 * 1000);
    return () => {
      off();
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [load, enabled]);

  return data;
}
