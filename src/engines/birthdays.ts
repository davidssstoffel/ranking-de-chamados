/**
 * Aniversários — apenas dia e mês; idade nunca é calculada.
 * Quem nasceu em 29/02 é comemorado em 28/02 nos anos não bissextos.
 * (A lógica das janelas de comemoração de 5 min chega na Fase 5.)
 */

import type { Collaborator, DateKey } from "@/domain/types";
import { daysInMonth, diffDays, parseDateKey, toDateKey } from "@/lib/time/zoned";

export function isBirthdayOn(c: Pick<Collaborator, "birthdayDay" | "birthdayMonth">, day: DateKey): boolean {
  const d = parseDateKey(day);
  if (c.birthdayMonth !== d.month) return false;
  if (c.birthdayDay === d.day) return true;
  // 29/02 em ano não bissexto → comemora no último dia de fevereiro.
  return c.birthdayMonth === 2 && c.birthdayDay === 29 && d.day === 28 && daysInMonth(d.year, 2) === 28;
}

export function birthdaysOn(collaborators: Collaborator[], day: DateKey): Collaborator[] {
  return collaborators
    .filter((c) => c.active && isBirthdayOn(c, day))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, "pt-BR"));
}

/** Próxima data de aniversário a partir de `today` (inclusive), com a regra de 29/02. */
export function nextBirthdayDate(c: Pick<Collaborator, "birthdayDay" | "birthdayMonth">, today: DateKey): DateKey {
  const t = parseDateKey(today);
  for (let year = t.year; year <= t.year + 1; year++) {
    let day = c.birthdayDay;
    if (c.birthdayMonth === 2 && day === 29 && daysInMonth(year, 2) === 28) day = 28;
    const key = toDateKey(year, c.birthdayMonth, day);
    if (key >= today) return key;
  }
  return toDateKey(t.year + 1, c.birthdayMonth, c.birthdayDay);
}

/** Dias até o próximo aniversário (0 = hoje). */
export function daysUntilBirthday(c: Pick<Collaborator, "birthdayDay" | "birthdayMonth">, today: DateKey): number {
  return diffDays(today, nextBirthdayDate(c, today));
}
