/**
 * Motor da comemoração de aniversário (especificação, seção 8).
 *
 * Regra: no dia do aniversário, a comemoração aparece em tela cheia nas
 * horas cheias (HH:00) e dura EXATAMENTE 5 minutos (HH:00:00 até HH:05:00),
 * pelo relógio real, no fuso configurado.
 *
 * Por que isso é recuperável sem guardar contadores:
 *   a janela atual é derivada só do horário. Se o painel abrir às 10:03,
 *   a janela 10:00–10:05 está ativa e termina às 10:05 — não reinicia os
 *   5 minutos. Se abrir às 10:07, não há janela até 11:00.
 *
 * Única informação persistida: `dismissedWindowKey` ("2026-11-23T10"), para
 * não reabrir uma janela que alguém fechou manualmente.
 */

import type { Collaborator, DateKey } from "@/domain/types";
import { CELEBRATION_RULES } from "@/config/defaults";
import { getZonedParts, toDateKey, zonedTimeToInstant } from "@/lib/time/zoned";
import { birthdaysOn } from "./birthdays";

export interface CelebrationWindow {
  /** Identificador estável da janela: "AAAA-MM-DDTHH". */
  key: string;
  date: DateKey;
  hour: number;
  startsAt: number;
  endsAt: number;
}

export interface HourRange {
  startHour: number;
  endHour: number;
}

const FULL_DAY: HourRange = { startHour: 0, endHour: 23 };
const DURATION_MS = CELEBRATION_RULES.durationMinutes * 60 * 1000;

function pad2(n: number): string {
  return n < 10 ? "0" + n : String(n);
}

export function windowKey(date: DateKey, hour: number): string {
  return date + "T" + pad2(hour);
}

/** Janela de comemoração que contém `now`, se houver (independe de aniversários). */
export function currentWindow(now: number, timeZone: string, range: HourRange = FULL_DAY): CelebrationWindow | null {
  const p = getZonedParts(now, timeZone);
  if (p.hour < range.startHour || p.hour > range.endHour) return null;
  const date = toDateKey(p.year, p.month, p.day);
  const startsAt = zonedTimeToInstant(date, pad2(p.hour) + ":00", timeZone);
  const endsAt = startsAt + DURATION_MS;
  if (now < startsAt || now >= endsAt) return null;
  return { key: windowKey(date, p.hour), date, hour: p.hour, startsAt, endsAt };
}

export interface CelebrationState {
  active: boolean;
  window: CelebrationWindow | null;
  /** Aniversariantes de hoje (ativos), em ordem alfabética. */
  people: Collaborator[];
  /** Milissegundos até o fim da janela atual (0 se inativa). */
  remainingMs: number;
}

export function getCelebrationState(
  collaborators: Collaborator[],
  now: number,
  timeZone: string,
  dismissedWindowKey: string | undefined,
  range: HourRange = FULL_DAY,
): CelebrationState {
  const p = getZonedParts(now, timeZone);
  const today = toDateKey(p.year, p.month, p.day);
  const people = birthdaysOn(collaborators, today);
  const window = people.length ? currentWindow(now, timeZone, range) : null;
  const active = !!window && window.key !== dismissedWindowKey;
  return {
    active,
    window,
    people,
    remainingMs: active && window ? window.endsAt - now : 0,
  };
}

/** Próximo horário de comemoração hoje (para o /admin informar). */
export function nextCelebrationToday(
  collaborators: Collaborator[],
  now: number,
  timeZone: string,
  range: HourRange = FULL_DAY,
): number | null {
  const p = getZonedParts(now, timeZone);
  const today = toDateKey(p.year, p.month, p.day);
  if (!birthdaysOn(collaborators, today).length) return null;
  for (let h = Math.max(p.hour, range.startHour); h <= range.endHour; h++) {
    const start = zonedTimeToInstant(today, pad2(h) + ":00", timeZone);
    if (start + DURATION_MS > now) return start;
  }
  return null;
}
