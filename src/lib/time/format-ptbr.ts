/**
 * Formatação em português do Brasil com tabelas fixas.
 * Mais barato e previsível que Intl com locale "pt-BR" (que em WebViews
 * antigas pode estar ausente e cair para inglês).
 */

import type { DateKey } from "@/domain/types";
import { parseDateKey, weekdayOf, type ZonedParts } from "./zoned";

export const WEEKDAYS_LONG = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
] as const;

export const WEEKDAYS_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;
export const WEEKDAYS_INITIAL = ["D", "S", "T", "Q", "Q", "S", "S"] as const;

export const MONTHS_LONG = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

export const MONTHS_SHORT = [
  "jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez",
] as const;

function pad2(n: number): string {
  return n < 10 ? "0" + n : String(n);
}

export function capitalize(s: string): string {
  return s.length ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** "13:25" */
export function formatClock(p: Pick<ZonedParts, "hour" | "minute">): string {
  return pad2(p.hour) + ":" + pad2(p.minute);
}

/** "23 de novembro de 2026" */
export function formatLongDate(key: DateKey): string {
  const d = parseDateKey(key);
  return d.day + " de " + MONTHS_LONG[d.month - 1] + " de " + d.year;
}

/** "Segunda-feira" */
export function formatWeekday(key: DateKey): string {
  const d = parseDateKey(key);
  return capitalize(WEEKDAYS_LONG[weekdayOf(d.year, d.month, d.day)]!);
}

/** "Novembro de 2026" */
export function formatMonthYear(year: number, month: number): string {
  return capitalize(MONTHS_LONG[month - 1]!) + " de " + year;
}

/** "23/11" */
export function formatDayMonth(day: number, month: number): string {
  return pad2(day) + "/" + pad2(month);
}

/** Duração legível: "1 h 05 min", "12 min", "menos de 1 min". */
export function formatDuration(ms: number): string {
  const totalMin = Math.floor(ms / 60000);
  if (totalMin < 1) return "menos de 1 min";
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return m + " min";
  return h + " h " + pad2(m) + " min";
}

/** "23/11/2026" */
export function formatDateBR(key: DateKey): string {
  const d = parseDateKey(key);
  return pad2(d.day) + "/" + pad2(d.month) + "/" + d.year;
}

/** "seg, 23/11/2026" */
export function formatDateShortWeekday(key: DateKey): string {
  const d = parseDateKey(key);
  return WEEKDAYS_SHORT[weekdayOf(d.year, d.month, d.day)] + ", " + formatDateBR(key);
}
