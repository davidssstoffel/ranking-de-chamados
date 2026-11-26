/**
 * Ranking semanal de chamados fechados (funções puras, testadas).
 *
 * Semana: começa no SÁBADO 00:00 e termina na SEXTA às 23:00 (hora em que o
 * placar zera), no fuso configurado. Entre sexta 23:00 e sábado 00:00 o
 * placar já mostra zero: lançamentos feitos nessa hora contam para a semana
 * que começa no sábado.
 *
 * Identificador da semana (`weekKey`) = data do sábado de início.
 *
 * Placar = soma dos lançamentos (+1, −1, ajustes) da semana. Nunca negativo.
 * Empate: fica na frente quem chegou primeiro àquele número.
 */

import type { DateKey, RankingEntry, RankingParticipant } from "@/domain/types";
import { addDays, dateKeyAt, getZonedParts, weekdayOfKey, zonedTimeToInstant } from "@/lib/time/zoned";

export const RESET_WEEKDAY = 5; // sexta
export const RESET_HOUR = 23;

export interface RankingWeek {
  key: DateKey; // sábado de início
  /** Instante em que esta semana zera (sexta 23:00). */
  resetsAt: number;
  /** Sexta-feira desta semana. */
  friday: DateKey;
}

/** Semana a que um instante pertence. */
export function weekOf(instant: number, timeZone: string): RankingWeek {
  const day = dateKeyAt(instant, timeZone);
  const wd = weekdayOfKey(day); // 0 = domingo … 6 = sábado
  const hour = getZonedParts(instant, timeZone).hour;
  // Dias desde o sábado de início.
  let sinceSat = (wd + 1) % 7; // sáb 0, dom 1, …, sex 6
  // Sexta a partir das 23:00 já é a semana seguinte.
  if (wd === RESET_WEEKDAY && hour >= RESET_HOUR) sinceSat = -1;
  const key = addDays(day, -sinceSat);
  const friday = addDays(key, 6);
  return { key, friday, resetsAt: zonedTimeToInstant(friday, "23:00", timeZone) };
}

export interface Standing {
  participant: RankingParticipant;
  count: number;
  /** Lançamentos de hoje (para o "+N hoje"). */
  today: number;
  /** Chamados rejeitados na semana / hoje. */
  rejectedWeek: number;
  rejectedToday: number;
  /** 1-based; empatados com a mesma contagem recebem posições seguidas (desempate por quem chegou antes). */
  position: number;
  /** Instante em que atingiu a contagem atual (desempate). */
  reachedAt: number;
}

export type TieBreak = "primeiro" | "menos-rejeitados";

export function standings(
  participants: RankingParticipant[],
  entries: RankingEntry[],
  weekKey: DateKey,
  today: DateKey,
  timeZone: string,
  tieBreak: TieBreak = "primeiro",
): Standing[] {
  const active = participants.filter((p) => p.active);
  const byId = new Map<string, { count: number; today: number; reachedAt: number; rejectedWeek: number; rejectedToday: number }>();
  for (const p of active) byId.set(p.id, { count: 0, today: 0, reachedAt: 0, rejectedWeek: 0, rejectedToday: 0 });

  const week = entries
    .filter((e) => e.weekKey === weekKey && byId.has(e.participantId))
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  for (const e of week) {
    const s = byId.get(e.participantId)!;
    const at = Date.parse(e.createdAt);
    s.count = Math.max(0, s.count + e.delta);
    if (e.delta !== 0) s.reachedAt = at;
    const isToday = dateKeyAt(at, timeZone) === today;
    if (e.kind === "rejeitado") {
      s.rejectedWeek++;
      if (isToday) s.rejectedToday++;
    } else if (isToday) s.today += e.delta;
  }

  const list = active.map((p) => ({ participant: p, ...byId.get(p.id)!, position: 0 }));
  list.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    if (tieBreak === "menos-rejeitados" && a.rejectedWeek !== b.rejectedWeek) return a.rejectedWeek - b.rejectedWeek;
    if (a.count > 0 && a.reachedAt !== b.reachedAt) return a.reachedAt - b.reachedAt;
    return a.participant.sortOrder - b.participant.sortOrder || a.participant.name.localeCompare(b.participant.name);
  });
  list.forEach((s, i) => (s.position = i + 1));
  return list;
}

/** Placar de um participante na semana (para o admin). */
export function countFor(entries: RankingEntry[], participantId: string, weekKey: DateKey): number {
  let c = 0;
  const list = entries
    .filter((e) => e.participantId === participantId && e.weekKey === weekKey)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  for (const e of list) c = Math.max(0, c + e.delta);
  return c;
}

/** Sexta-feira, da hora dos parabéns até zerar (23:00), com alguém pontuando. */
export function isCongratsTime(instant: number, timeZone: string, congratsHour: number): boolean {
  const day = dateKeyAt(instant, timeZone);
  if (weekdayOfKey(day) !== RESET_WEEKDAY) return false;
  const h = getZonedParts(instant, timeZone).hour;
  return h >= congratsHour && h < RESET_HOUR;
}

export interface PastWinner {
  weekKey: DateKey;
  name: string;
  participantId: string;
  count: number;
}

/** Campeões das semanas anteriores (mais recente primeiro). */
export function pastWinners(
  participants: RankingParticipant[],
  entries: RankingEntry[],
  currentWeek: DateKey,
  timeZone: string,
  limit = 8,
): PastWinner[] {
  const weeks = Array.from(new Set(entries.map((e) => e.weekKey)))
    .filter((w) => w < currentWeek)
    .sort()
    .reverse()
    .slice(0, limit);
  const out: PastWinner[] = [];
  for (const w of weeks) {
    // Inclui inativos: quem venceu continua no histórico.
    const all = participants.map((p) => ({ ...p, active: true }));
    const top = standings(all, entries, w, "0000-00-00", timeZone)[0];
    if (top && top.count > 0) out.push({ weekKey: w, name: top.participant.name, participantId: top.participant.id, count: top.count });
  }
  return out;
}

/** Lançamentos com mais de N semanas podem ser apagados (mantém o histórico recente). */
export function isOldEntry(e: RankingEntry, currentWeek: DateKey, keepWeeks = 12): boolean {
  return e.weekKey < addDays(currentWeek, -7 * keepWeeks);
}

export const DEFAULT_PARTICIPANT_COLORS = ["#38bdf8", "#a78bfa", "#f472b6", "#34d399", "#fb923c", "#facc15", "#60a5fa", "#f87171"];

// ---------------------------------------------------------------------------
// Histórico de ultrapassagens
// ---------------------------------------------------------------------------

export type MoveKind = "abriu" | "lideranca" | "caiu" | "subiu" | "desceu" | "rejeitado";

export interface MoveEvent {
  /** Estável entre recargas (derivado dos lançamentos). */
  id: string;
  at: number;
  kind: MoveKind;
  participantId: string;
  /** Texto pronto para a tela. */
  text: string;
  /** O mesmo texto sem o nome no começo (para mostrar na frente do nome da pessoa). */
  short: string;
}

/** Lançamentos seguidos da mesma pessoa, sem ninguém no meio e com menos de 30 min entre eles, contam como um só "lote". */
const BURST_GAP_MS = 30 * 60 * 1000;

function ord(n: number): string {
  return n + "º";
}

function plural(n: number, one: string, many: string): string {
  return n + " " + (n === 1 ? one : many);
}

/**
 * Reconstrói a semana lançamento a lançamento e gera os acontecimentos:
 *  - "abriu":     primeiro chamado da semana;
 *  - "lideranca": X ultrapassou Y e assumiu a liderança (+ "caiu" para Y);
 *  - "subiu":     X fechou N chamados e subiu K posições (ultrapassando Y);
 *  - "desceu":    X caiu de posição por um ajuste (−1 / total menor).
 * Lista do mais recente para o mais antigo.
 */
export function moveHistory(participants: RankingParticipant[], entries: RankingEntry[], weekKey: DateKey): MoveEvent[] {
  const active = participants.filter((p) => p.active);
  const name = new Map(active.map((p) => [p.id, p.name] as const));
  const state = new Map<string, { count: number; reachedAt: number }>();
  for (const p of active) state.set(p.id, { count: 0, reachedAt: 0 });

  const rank = (): string[] =>
    active
      .slice()
      .sort((a, b) => {
        const sa = state.get(a.id)!;
        const sb = state.get(b.id)!;
        if (sb.count !== sa.count) return sb.count - sa.count;
        if (sa.count > 0 && sa.reachedAt !== sb.reachedAt) return sa.reachedAt - sb.reachedAt;
        return a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
      })
      .map((p) => p.id);

  const week = entries
    .filter((e) => e.weekKey === weekKey && state.has(e.participantId) && e.delta !== 0)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));

  // Agrupa em lotes.
  const bursts: RankingEntry[][] = [];
  for (const e of week) {
    const last = bursts[bursts.length - 1];
    const prev = last && last[last.length - 1];
    if (
      prev &&
      prev.participantId === e.participantId &&
      (prev.kind === "rejeitado") === (e.kind === "rejeitado") &&
      Date.parse(e.createdAt) - Date.parse(prev.createdAt) <= BURST_GAP_MS
    ) {
      last!.push(e);
    } else bursts.push([e]);
  }

  const out: MoveEvent[] = [];
  const ev = (id: string, at: number, kind: MoveKind, participantId: string, short: string) =>
    out.push({ id, at, kind, participantId, short, text: name.get(participantId) + " " + short });
  let anyone = false;
  for (const burst of bursts) {
    const who = burst[0]!.participantId;
    const before = rank();
    const totalBefore = state.get(who)!.count;
    for (const e of burst) {
      const s = state.get(who)!;
      s.count = Math.max(0, s.count + e.delta);
      s.reachedAt = Date.parse(e.createdAt);
    }
    const gained = state.get(who)!.count - totalBefore;
    const after = rank();
    const last = burst[burst.length - 1]!;
    const at = Date.parse(last.createdAt);
    const oldPos = before.indexOf(who) + 1;
    const newPos = after.indexOf(who) + 1;
    const n = name.get(who)!;
    const fechou = gained > 0 ? "fechou " + plural(gained, "chamado", "chamados") + " e " : "";

    if (burst[0]!.kind === "rejeitado") {
      const qtd = burst.length;
      const base = "teve " + plural(qtd, "chamado rejeitado", "chamados rejeitados");
      ev(last.id + ":rejeitado", at, "rejeitado", who, newPos > oldPos ? base + " e caiu para " + ord(newPos) + " lugar." : base + ".");
      if (newPos > oldPos) {
        // Quem subiu por causa disso
        const up = after[oldPos - 1];
        if (oldPos === 1 && up) ev(last.id + ":lideranca", at, "lideranca", up, "assumiu a liderança!");
      }
      continue;
    }

    if (!anyone && gained > 0) {
      anyone = true;
      ev(last.id + ":abriu", at, "abriu", who, "abriu o placar da semana!");
      if (newPos === 1) continue;
    }

    if (newPos < oldPos) {
      // Quem foi ultrapassado: estava à frente e agora está atrás.
      const passed = before.slice(newPos - 1, oldPos - 1).filter((id) => after.indexOf(id) > newPos - 1);
      if (newPos === 1) {
        const prevLeader = before[0]!;
        ev(last.id + ":lideranca", at, "lideranca", who, "ultrapassou " + name.get(prevLeader) + " e assumiu a liderança!");
        ev(last.id + ":caiu", at, "caiu", prevLeader, "caiu para " + ord(after.indexOf(prevLeader) + 1) + " lugar.");
      } else {
        const steps = oldPos - newPos;
        const quem = passed.length === 1 ? ", ultrapassando " + name.get(passed[0]!) : "";
        ev(last.id + ":subiu", at, "subiu", who, fechou + "subiu " + (steps === 1 ? "uma posição" : steps + " posições") + quem + " (agora " + ord(newPos) + ").");
        // Quem foi ultrapassado também ganha o destaque na linha dele.
        for (const id of passed) ev(last.id + ":caiu:" + id, at, "caiu", id, "perdeu a posição para " + n + " e caiu para " + ord(after.indexOf(id) + 1) + ".");
      }
    } else if (newPos > oldPos) {
      ev(last.id + ":desceu", at, "desceu", who, "caiu para " + ord(newPos) + " lugar.");
    }
  }
  // Mais recente primeiro; no mesmo instante, mantém a ordem lógica (quem subiu antes de quem caiu).
  return out
    .map((e, i) => ({ e, i }))
    .sort((a, b) => b.e.at - a.e.at || b.i - a.i)
    .map((x) => x.e);
}

/** Destaque mais recente de cada pessoa na semana (texto curto para a linha dela). */
export function latestHighlights(events: MoveEvent[]): Map<string, MoveEvent> {
  const out = new Map<string, MoveEvent>();
  for (const e of events) if (!out.has(e.participantId)) out.set(e.participantId, e);
  return out;
}
