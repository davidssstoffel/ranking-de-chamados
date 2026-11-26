/**
 * Utilitários de data/hora com fuso horário explícito.
 *
 * Por que não usar só `new Date()`?
 *   O relógio do tablet pode estar em qualquer fuso (ROM personalizada,
 *   configuração errada). Toda a lógica de "que dia é hoje", "faltam quantos
 *   minutos" e "é hora cheia?" é calculada no fuso configurado no /admin
 *   (padrão America/Sao_Paulo), a partir do instante real (epoch ms).
 *
 * Compatibilidade:
 *   - Usa `Intl.DateTimeFormat` com `timeZone` (Chrome 24+).
 *   - `formatToParts` (Chrome 57+) com fallback por regex para WebViews antigas.
 *   - `hour12: false` em vez de `hourCycle` (Chrome 73+). Alguns Chromium
 *     antigos devolvem "24" para meia-noite; isso é normalizado para 0.
 *   - Se o fuso não for suportado, cai para o fuso do dispositivo e
 *     `isTimeZoneSupported()` devolve false (exibido em /diagnostico).
 *   - Formatters são criados uma vez e reutilizados (criação é cara em CPU antiga).
 */

import type { DateKey, TimeOfDay } from "@/domain/types";

export interface ZonedParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number;
  second: number;
  weekday: number; // 0 = domingo
}

const formatterCache: Record<string, Intl.DateTimeFormat | null> = {};

function getFormatter(timeZone: string): Intl.DateTimeFormat | null {
  if (timeZone in formatterCache) return formatterCache[timeZone] ?? null;
  let fmt: Intl.DateTimeFormat | null = null;
  try {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  } catch {
    fmt = null; // RangeError: fuso desconhecido ou Intl sem suporte a timeZone
  }
  formatterCache[timeZone] = fmt;
  return fmt;
}

export function isTimeZoneSupported(timeZone: string): boolean {
  return getFormatter(timeZone) !== null;
}

/** Dia da semana (0 = domingo) de uma data de calendário, sem depender de fuso. */
export function weekdayOf(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

const FALLBACK_RE = /(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s+(\d{1,2}):(\d{2}):(\d{2})/;

/** Decompõe um instante em data/hora de parede no fuso indicado. */
export function getZonedParts(instant: number | Date, timeZone: string): ZonedParts {
  const ms = typeof instant === "number" ? instant : instant.getTime();
  const date = new Date(ms);
  const fmt = getFormatter(timeZone);

  if (!fmt) {
    // Fallback: fuso local do dispositivo.
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
      hour: date.getHours(),
      minute: date.getMinutes(),
      second: date.getSeconds(),
      weekday: date.getDay(),
    };
  }

  let year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0;

  if (typeof fmt.formatToParts === "function") {
    const parts = fmt.formatToParts(date);
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]!;
      const v = parseInt(p.value, 10);
      switch (p.type) {
        case "year": year = v; break;
        case "month": month = v; break;
        case "day": day = v; break;
        case "hour": hour = v; break;
        case "minute": minute = v; break;
        case "second": second = v; break;
        default: break;
      }
    }
  } else {
    const m = FALLBACK_RE.exec(fmt.format(date));
    if (m) {
      month = +m[1]!; day = +m[2]!; year = +m[3]!;
      hour = +m[4]!; minute = +m[5]!; second = +m[6]!;
    }
  }

  if (hour === 24) hour = 0;
  return { year, month, day, hour, minute, second, weekday: weekdayOf(year, month, day) };
}

/** Diferença (ms) entre o horário de parede no fuso e o UTC, para um instante. */
export function getTimeZoneOffsetMs(instant: number, timeZone: string): number {
  const p = getZonedParts(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const truncated = instant - (((instant % 1000) + 1000) % 1000);
  return asUtc - truncated;
}

/**
 * Converte "data + hora de parede" no fuso para instante absoluto (epoch ms).
 * Trata corretamente fusos com horário de verão (duas passadas).
 */
export function zonedTimeToInstant(dateKey: DateKey, time: TimeOfDay, timeZone: string): number {
  const d = parseDateKey(dateKey);
  const t = parseTimeOfDay(time);
  const wallAsUtc = Date.UTC(d.year, d.month - 1, d.day, Math.floor(t / 60), t % 60, 0);
  const offset1 = getTimeZoneOffsetMs(wallAsUtc, timeZone);
  let instant = wallAsUtc - offset1;
  const offset2 = getTimeZoneOffsetMs(instant, timeZone);
  if (offset2 !== offset1) instant = wallAsUtc - offset2;
  return instant;
}

// ---------------------------------------------------------------------------
// DateKey ("YYYY-MM-DD") — aritmética de calendário pura, sem fuso
// ---------------------------------------------------------------------------

function pad2(n: number): string {
  return n < 10 ? "0" + n : String(n);
}

export function toDateKey(year: number, month: number, day: number): DateKey {
  return year + "-" + pad2(month) + "-" + pad2(day);
}

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidDateKey(value: string): boolean {
  const m = DATE_KEY_RE.exec(value);
  if (!m) return false;
  const y = +m[1]!, mo = +m[2]!, d = +m[3]!;
  return mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}

export function isValidTimeOfDay(value: string): boolean {
  return TIME_RE.test(value);
}

export function parseDateKey(key: DateKey): { year: number; month: number; day: number } {
  const m = DATE_KEY_RE.exec(key);
  if (!m) throw new Error("Data inválida (esperado AAAA-MM-DD): " + key);
  return { year: +m[1]!, month: +m[2]!, day: +m[3]! };
}

/** "HH:mm" → minutos desde meia-noite. */
export function parseTimeOfDay(time: TimeOfDay): number {
  const m = TIME_RE.exec(time);
  if (!m) throw new Error("Horário inválido (esperado HH:mm): " + time);
  return +m[1]! * 60 + +m[2]!;
}

export function formatTimeOfDay(minutes: number): TimeOfDay {
  const m = ((minutes % 1440) + 1440) % 1440;
  return pad2(Math.floor(m / 60)) + ":" + pad2(m % 60);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(key: DateKey, days: number): DateKey {
  const d = parseDateKey(key);
  const dt = new Date(Date.UTC(d.year, d.month - 1, d.day + days));
  return toDateKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** Diferença em dias de calendário (b - a). */
export function diffDays(a: DateKey, b: DateKey): number {
  const pa = parseDateKey(a), pb = parseDateKey(b);
  return Math.round(
    (Date.UTC(pb.year, pb.month - 1, pb.day) - Date.UTC(pa.year, pa.month - 1, pa.day)) / 86400000,
  );
}

export function weekdayOfKey(key: DateKey): number {
  const d = parseDateKey(key);
  return weekdayOf(d.year, d.month, d.day);
}

export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const idx = year * 12 + (month - 1) + delta;
  return { year: Math.floor(idx / 12), month: (idx % 12 + 12) % 12 + 1 };
}

/** Data de calendário "hoje" no fuso, para um instante. */
export function dateKeyAt(instant: number, timeZone: string): DateKey {
  const p = getZonedParts(instant, timeZone);
  return toDateKey(p.year, p.month, p.day);
}

/**
 * Grade do calendário mensal: sempre 6 semanas × 7 dias (42 células), para
 * que a altura do calendário seja fixa e a tela nunca precise rolar.
 */
export function monthGrid(year: number, month: number, weekStartsOn: 0 | 1 = 0): DateKey[] {
  const first = weekdayOf(year, month, 1);
  const lead = (first - weekStartsOn + 7) % 7;
  const start = addDays(toDateKey(year, month, 1), -lead);
  const cells: DateKey[] = [];
  for (let i = 0; i < 42; i++) cells.push(addDays(start, i));
  return cells;
}
