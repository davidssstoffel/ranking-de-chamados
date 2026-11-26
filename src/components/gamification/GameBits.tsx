"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { AchievementDef } from "@/domain/types";
import { RARITY_COLOR, RARITY_LABEL } from "@/config/gamification";
import type { Occurrence, ParticipantGame } from "@/engines/gamification";
import { AchievementIcon } from "./AchievementIcon";

/**
 * Ao lado do nome: o emblema do dia (o mais raro) com o nome dele, e "+N" se a
 * pessoa ganhou outros hoje. Sem emblema hoje, não mostra nada.
 */
export function GameIndicators({
  game,
  byId,
  size = 22,
}: {
  game: ParticipantGame;
  byId: Map<string, AchievementDef>;
  size?: number;
}) {
  const def = game.todayBadges.length ? byId.get(game.todayBadges[0]!) : undefined;
  if (!def) return null;
  const extra = game.todayBadges.length - 1;
  return (
    <span className="flex min-w-0 items-center" data-indicadores data-emblema-dia={def.id}>
      <span className="flex-none">
        <AchievementIcon def={def} size={size} />
      </span>
      <span className="ml-1.5 truncate text-sm font-semibold" style={{ color: RARITY_COLOR[def.rarity] }}>
        {def.name}
      </span>
      {extra > 0 && <span className="ml-1.5 flex-none text-xs font-semibold text-muted">+{extra}</span>}
    </span>
  );
}

/**
 * Notificação estilo jogo: "CONQUISTA DESBLOQUEADA!".
 * Na primeira carga, só mostra conquistas dos últimos 10 min (não repete as antigas).
 */
export function AchievementToasts({
  occurrences,
  byId,
  nameOf,
  now,
}: {
  occurrences: Occurrence[];
  byId: Map<string, AchievementDef>;
  nameOf: (pid: string) => string;
  now: number;
}) {
  const seen = useRef<Set<string> | null>(null);
  const [queue, setQueue] = useState<Occurrence[]>([]);
  useEffect(() => {
    const fresh: Occurrence[] = [];
    if (seen.current === null) {
      seen.current = new Set();
      for (const o of occurrences) {
        seen.current.add(o.key);
        if (now - o.at < 10 * 60 * 1000 && now >= o.at) fresh.push(o);
      }
    } else {
      for (const o of occurrences) {
        if (!seen.current.has(o.key)) {
          seen.current.add(o.key);
          fresh.push(o);
        }
      }
    }
    if (fresh.length) setQueue((q) => q.concat(fresh.slice(-4)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [occurrences]);
  const current = queue[0];
  useEffect(() => {
    if (!current) return;
    const t = setTimeout(() => setQueue((q) => q.slice(1)), 6500);
    return () => clearTimeout(t);
  }, [current]);
  if (!current) return null;
  const d = byId.get(current.achievementId);
  if (!d) return null;
  const color = RARITY_COLOR[d.rarity];
  return (
    <div
      key={current.key}
      className="animate-toast-in pointer-events-none absolute left-0 right-0 top-4 z-40 mx-auto flex max-w-[44rem] items-center rounded-2xl px-5 py-4"
      style={{ backgroundColor: "rgb(var(--surface))", border: "3px solid " + color, boxShadow: "0 12px 40px rgba(0,0,0,.55), 0 0 30px " + color + "55" }}
      role="status"
      data-conquista-desbloqueada
    >
      <AchievementIcon def={d} size={72} />
      <div className="ml-4 min-w-0 flex-1">
        <div className="text-sm font-bold uppercase tracking-[0.2em]" style={{ color }}>
          🏆 Conquista desbloqueada!
        </div>
        <div className="truncate text-2xl font-bold">
          {nameOf(current.participantId)} · {d.name}
        </div>
        <div className="truncate text-base text-muted">
          {d.description} <span style={{ color }}>({RARITY_LABEL[d.rarity]})</span>
        </div>
      </div>
    </div>
  );
}

/** Conquistas recentes da equipe (quem ganhou o quê e quando). */
export function TeamAchievementsDrawer({
  occurrences,
  byId,
  nameOf,
  timeZone,
  onClose,
}: {
  occurrences: Occurrence[];
  byId: Map<string, AchievementDef>;
  nameOf: (pid: string) => string;
  timeZone: string;
  onClose: () => void;
}) {
  const recent = occurrences.slice().reverse().slice(0, 60);
  return (
    <div
      className="animate-fade-in absolute bottom-0 left-0 right-0 top-0 z-30 flex items-start justify-end bg-bg/70 p-5"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      onPointerUp={(e) => e.stopPropagation()}
      role="presentation"
    >
      <section className="card flex max-h-full w-[32rem] flex-col px-5 py-4" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Conquistas da equipe" data-conquistas-equipe>
        <div className="flex items-center">
          <span className="mr-2 text-2xl">🏆</span>
          <h2 className="flex-1 text-2xl font-semibold">Conquistas da equipe</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-12 w-12 items-center justify-center rounded-full text-muted active:bg-surface-2">
            <X className="h-7 w-7" />
          </button>
        </div>
        {recent.length === 0 ? (
          <p className="mt-3 text-lg text-muted">Ninguém desbloqueou conquistas ainda.</p>
        ) : (
          <ol className="mt-2 min-h-0 flex-1 overflow-y-auto">
            {recent.map((o) => {
              const d = byId.get(o.achievementId)!;
              return (
                <li key={o.key} className="flex items-center border-b border-border/40 py-2 last:border-b-0">
                  <AchievementIcon def={d} size={38} />
                  <span className="ml-3 min-w-0 flex-1">
                    <span className="block truncate text-base">
                      <b>{nameOf(o.participantId)}</b> · {d.name}
                    </span>
                    <span className="tabular text-sm text-muted">
                      {new Date(o.at).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone })}
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
