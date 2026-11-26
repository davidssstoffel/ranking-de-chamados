/**
 * Motor da gamificação (funções puras, testadas em tests/gamification.test.ts).
 *
 * Princípio: as conquistas NÃO são gravadas uma a uma. Elas são DERIVADAS dos
 * lançamentos de chamados (fechado/rejeitado), das ausências e das regras.
 * Consequências:
 *  - idempotente: calcular de novo (ou "reprocessar a semana") dá sempre o
 *    mesmo resultado, nunca duplica;
 *  - todos os aparelhos chegam ao mesmo resultado (os dados vêm da nuvem);
 *  - corrigir um lançamento corrige as conquistas automaticamente;
 *  - correções manuais do administrador (conceder/revogar) ficam no registro
 *    de auditoria e são aplicadas por cima, com chave única por ocorrência.
 *
 * Conquistas não alteram a pontuação do ranking.
 */

import type {
  Absence,
  AchievementDef,
  DateKey,
  GamificationAudit,
  GamificationSettings,
  RankingEntry,
  RankingParticipant,
} from "@/domain/types";
import { effectiveCatalog } from "@/config/gamification";
import { standings, weekOf, type TieBreak } from "./ranking";
import { addDays, dateKeyAt, parseDateKey, toDateKey, weekdayOfKey, zonedTimeToInstant } from "@/lib/time/zoned";

export interface GamificationInput {
  participants: RankingParticipant[];
  entries: RankingEntry[];
  settings: GamificationSettings;
  absences: Absence[];
  audit: GamificationAudit[];
  now: number;
  timeZone: string;
}

export interface Occurrence {
  /** Chave única (garante que a mesma conquista não se repete no mesmo dia/semana). */
  key: string;
  achievementId: string;
  participantId: string;
  at: number;
  day: DateKey;
  weekKey?: DateKey;
  manual?: boolean;
}

export interface AchievementSummary {
  achievementId: string;
  count: number;
  first: number;
  last: number;
}

export interface ParticipantGame {
  participantId: string;
  level: number;
  maxLevel: number;
  streak: number;
  bestStreak: number;
  totalWins: number;
  weeksWithoutWin: number;
  closed: number;
  rejected: number;
  valid: number;
  /** 0–1, ou null sem chamados. */
  approval: number | null;
  lastWeekChampion: boolean;
  fichaLimpaActive: boolean;
  /** Emblemas de hoje (ids), do mais raro para o mais comum. */
  todayBadges: string[];
  summaries: Map<string, AchievementSummary>;
  occurrences: Occurrence[];
  /** Histórico de nível semana a semana. */
  levelHistory: Array<{ weekKey: DateKey; level: number; result: "venceu" | "perdeu" | "ausente" | "sem-campeao" }>;
}

export interface WeekOutcome {
  weekKey: DateKey;
  championId: string | null;
  order: string[];
  counts: Record<string, number>;
  decidedAt: number;
}

export interface GamificationResult {
  catalog: AchievementDef[];
  byId: Map<string, AchievementDef>;
  occurrences: Occurrence[];
  participants: Map<string, ParticipantGame>;
  weeks: WeekOutcome[];
  today: DateKey;
}

const RARITY_RANK: Record<string, number> = { comum: 0, incomum: 1, rara: 2, epica: 3, lendaria: 4, mitica: 5 };
const num = (v: unknown, d: number) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && isFinite(Number(v)) ? Number(v) : d);
const str = (v: unknown, d: string) => (typeof v === "string" && v ? v : d);

interface Ev {
  t: number;
  type: "c" | "r";
}

export function computeGamification(input: GamificationInput): GamificationResult {
  const { participants, entries, settings, absences, now, timeZone: tz } = input;
  const tieBreak = settings.tieBreak as TieBreak;
  const catalog = effectiveCatalog(settings).filter((d) => d.enabled && (!d.negative || settings.negativesEnabled));
  const byId = new Map(catalog.map((d) => [d.id, d] as const));
  const ofType = (t: AchievementDef["rule"]["type"]) => catalog.filter((d) => d.rule.type === t);
  const today = dateKeyAt(now, tz);
  const occ = new Map<string, Occurrence>();
  const add = (o: Occurrence) => {
    if (!occ.has(o.key)) occ.set(o.key, o);
  };

  // ------------------------------------------------------------ calendário
  const holidays = new Set(settings.holidays);
  const workdays = new Set(settings.workdays);
  const isWorkday = (d: DateKey) => workdays.has(weekdayOfKey(d)) && !holidays.has(d);
  const absentSet = new Map<string, Absence[]>();
  for (const a of absences) {
    const l = absentSet.get(a.participantId) || [];
    l.push(a);
    absentSet.set(a.participantId, l);
  }
  const isAbsent = (pid: string, d: DateKey) => (absentSet.get(pid) || []).some((a) => a.from <= d && d <= a.to);
  const dayStart = (d: DateKey) => zonedTimeToInstant(d, settings.workStart, tz);
  const dayEnd = (d: DateKey) => zonedTimeToInstant(d, settings.workEnd, tz);
  const dayEnded = (d: DateKey) => now >= dayEnd(d);

  // ------------------------------------------------------------ eventos por pessoa
  const sorted = entries.slice().sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  const seqOf = new Map<string, Ev[]>();
  for (const p of participants) seqOf.set(p.id, []);
  for (const e of sorted) {
    const seq = seqOf.get(e.participantId);
    if (!seq) continue;
    const t = Date.parse(e.createdAt);
    if (e.kind === "rejeitado") seq.push({ t, type: "r" });
    else if (e.delta > 0) for (let i = 0; i < e.delta; i++) seq.push({ t, type: "c" });
    else if (e.delta < 0) {
      // Correção: desfaz os últimos fechamentos.
      let n = -e.delta;
      for (let i = seq.length - 1; i >= 0 && n > 0; i--) {
        if (seq[i]!.type === "c") {
          seq.splice(i, 1);
          n--;
        }
      }
    }
  }
  const closesByDay = new Map<string, Map<DateKey, number[]>>();
  const rejectsByWeek = new Map<string, Map<DateKey, number[]>>();
  for (const [pid, seq] of Array.from(seqOf.entries())) {
    const m = new Map<DateKey, number[]>();
    const rw = new Map<DateKey, number[]>();
    for (const ev of seq) {
      if (ev.type === "c") {
        const d = dateKeyAt(ev.t, tz);
        (m.get(d) || m.set(d, []).get(d)!).push(ev.t);
      } else {
        const w = weekOf(ev.t, tz).key;
        (rw.get(w) || rw.set(w, []).get(w)!).push(ev.t);
      }
    }
    closesByDay.set(pid, m);
    rejectsByWeek.set(pid, rw);
  }

  const firstEntryDay = new Map<string, DateKey>();
  for (const e of sorted) if (!firstEntryDay.has(e.participantId)) firstEntryDay.set(e.participantId, dateKeyAt(Date.parse(e.createdAt), tz));
  const startDay = (p: RankingParticipant): DateKey => {
    const c = Date.parse(p.createdAt);
    const fromCreated = isFinite(c) ? dateKeyAt(c, tz) : null;
    const fromEntry = firstEntryDay.get(p.id) || null;
    if (fromCreated && fromEntry) return fromCreated < fromEntry ? fromCreated : fromEntry;
    return fromCreated || fromEntry || today;
  };
  const worked = (p: RankingParticipant, d: DateKey) => isWorkday(d) && !isAbsent(p.id, d) && d >= startDay(p);

  // ------------------------------------------------------------ posições ao longo do tempo
  const active = participants.filter((p) => p.active);
  const dayPassed = new Map<string, Array<{ id: string; t: number }>>(); // pid|day
  const fogueteAt = new Map<string, number>(); // pid|day
  const lastInWeek = new Set<string>(); // pid|week
  if (active.length >= 2) {
    const weeks = Array.from(new Set(sorted.map((e) => e.weekKey))).sort();
    for (const wk of weeks) {
      const st = new Map<string, { count: number; reachedAt: number; rej: number }>();
      for (const p of active) st.set(p.id, { count: 0, reachedAt: 0, rej: 0 });
      const order = () =>
        active
          .slice()
          .sort((a, b) => {
            const x = st.get(a.id)!;
            const y = st.get(b.id)!;
            if (y.count !== x.count) return y.count - x.count;
            if (tieBreak === "menos-rejeitados" && x.rej !== y.rej) return x.rej - y.rej;
            if (x.count > 0 && x.reachedAt !== y.reachedAt) return x.reachedAt - y.reachedAt;
            return a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
          })
          .map((p) => p.id);
      const strictLast = (): string | null => {
        let min = Infinity;
        let who: string | null = null;
        let ties = 0;
        for (const p of active) {
          const c = st.get(p.id)!.count;
          if (c < min) {
            min = c;
            who = p.id;
            ties = 1;
          } else if (c === min) ties++;
        }
        return ties === 1 ? who : null;
      };
      const wasLastToday = new Set<string>();
      let curDay = "";
      for (const e of sorted) {
        if (e.weekKey !== wk || !st.has(e.participantId) || e.delta === 0) continue;
        const t = Date.parse(e.createdAt);
        const d = dateKeyAt(t, tz);
        if (d !== curDay) {
          curDay = d;
          wasLastToday.clear();
          const l = strictLast();
          if (l) wasLastToday.add(l);
        }
        const before = order();
        const s = st.get(e.participantId)!;
        s.count = Math.max(0, s.count + e.delta);
        s.reachedAt = t;
        if (e.kind === "rejeitado") s.rej++;
        const after = order();
        const who = e.participantId;
        const ob = before.indexOf(who);
        const oa = after.indexOf(who);
        if (oa < ob) {
          for (const id of before.slice(oa, ob)) {
            if (after.indexOf(id) > oa) {
              const k = who + "|" + d;
              (dayPassed.get(k) || dayPassed.set(k, []).get(k)!).push({ id, t });
            }
          }
        }
        const l = strictLast();
        if (l) {
          wasLastToday.add(l);
          lastInWeek.add(l + "|" + wk);
        }
        if (after[0] === who && s.count > 0 && wasLastToday.has(who) && !fogueteAt.has(who + "|" + d)) fogueteAt.set(who + "|" + d, t);
      }
    }
  }

  // ------------------------------------------------------------ emblemas diários
  const qtdDefs = ofType("dia_qtd").sort((a, b) => num(b.rule.params.min, 0) - num(a.rule.params.min, 0));
  for (const p of participants) {
    const days = closesByDay.get(p.id)!;
    const sd = startDay(p);
    for (let d = sd; d <= today; d = addDays(d, 1)) {
      const closes = (days.get(d) || []).slice().sort((a, b) => a - b);
      const n = closes.length;
      const wk = weekOf(dayStart(d), tz).key;
      const k = (id: string) => "d:" + id + ":" + p.id + ":" + d;
      // Quantidade: só o maior nível do dia.
      for (const def of qtdDefs) {
        const min = num(def.rule.params.min, 1);
        if (n >= min) {
          add({ key: k(def.id), achievementId: def.id, participantId: p.id, at: closes[min - 1]!, day: d, weekKey: wk });
          break;
        }
      }
      for (const def of ofType("dia_janela")) {
        const q = num(def.rule.params.qtd, 3);
        const win = num(def.rule.params.minutos, 30) * 60000;
        for (let i = 0; i + q - 1 < n; i++) {
          if (closes[i + q - 1]! - closes[i]! <= win) {
            add({ key: k(def.id), achievementId: def.id, participantId: p.id, at: closes[i + q - 1]!, day: d, weekKey: wk });
            break;
          }
        }
      }
      for (const def of ofType("dia_antes_hora")) {
        const q = num(def.rule.params.qtd, 5);
        const limit = zonedTimeToInstant(d, str(def.rule.params.hora, "12:00"), tz);
        const before = closes.filter((t) => t < limit);
        if (before.length >= q) add({ key: k(def.id), achievementId: def.id, participantId: p.id, at: before[q - 1]!, day: d, weekKey: wk });
      }
      const pass = dayPassed.get(p.id + "|" + d) || [];
      for (const def of ofType("dia_ultrapassou")) {
        const min = num(def.rule.params.min, 3);
        const seen = new Set<string>();
        for (const x of pass) {
          seen.add(x.id);
          if (seen.size >= min) {
            add({ key: k(def.id), achievementId: def.id, participantId: p.id, at: x.t, day: d, weekKey: wk });
            break;
          }
        }
      }
      const fog = fogueteAt.get(p.id + "|" + d);
      if (fog !== undefined) for (const def of ofType("dia_ultimo_ao_primeiro")) add({ key: k(def.id), achievementId: def.id, participantId: p.id, at: fog, day: d, weekKey: wk });

      if (!worked(p, d)) continue; // as regras abaixo valem só em dia trabalhado
      const s0 = dayStart(d);
      const e0 = dayEnd(d);
      for (const def of ofType("dia_lacuna")) {
        const gap = num(def.rule.params.horas, 3) * 3600000;
        const inside = closes.filter((t) => t >= s0 && t <= e0);
        for (let i = 1; i < inside.length; i++) {
          if (inside[i]! - inside[i - 1]! > gap) {
            add({ key: k(def.id), achievementId: def.id, participantId: p.id, at: inside[i]!, day: d, weekKey: wk });
            break;
          }
        }
      }
      for (const def of ofType("dia_primeiro_ultima_hora")) {
        const from = e0 - num(def.rule.params.minutos, 60) * 60000;
        if (n > 0 && closes[0]! >= from && closes[0]! < e0) add({ key: k(def.id), achievementId: def.id, participantId: p.id, at: closes[0]!, day: d, weekKey: wk });
      }
      if (n === 0 && dayEnded(d)) for (const def of ofType("dia_zero")) add({ key: k(def.id), achievementId: def.id, participantId: p.id, at: e0, day: d, weekKey: wk });
    }
  }

  // ------------------------------------------------------------ semanas (campeão, níveis)
  const games = new Map<string, ParticipantGame>();
  for (const p of participants) {
    games.set(p.id, {
      participantId: p.id,
      level: 0,
      maxLevel: 0,
      streak: 0,
      bestStreak: 0,
      totalWins: 0,
      weeksWithoutWin: 0,
      closed: 0,
      rejected: 0,
      valid: 0,
      approval: null,
      lastWeekChampion: false,
      fichaLimpaActive: false,
      todayBadges: [],
      summaries: new Map(),
      occurrences: [],
      levelHistory: [],
    });
  }
  const weeks: WeekOutcome[] = [];
  const earliest = participants.map(startDay).sort()[0];
  if (earliest) {
    const maxLevel = Math.max(1, settings.maxLevel || 10);
    const grace = Math.max(1, settings.decayGraceWeeks || 2);
    const perWeek = Math.max(0, settings.decayPerWeek);
    const drought = new Map<string, { lost: number; frozen: boolean }>();
    const vice = new Map<string, number>();
    const zeroWeeks = new Map<string, number>();
    let prevChampion: string | null = null;
    for (let wk = weekOf(dayStart(earliest), tz).key; ; wk = addDays(wk, 7)) {
      const friday = addDays(wk, 6);
      const decidedAt = dayEnd(friday);
      if (now < decidedAt) break;
      const st = standings(active, sorted, wk, "0000-00-00", tz, tieBreak);
      const champion = st[0] && st[0].count > 0 ? st[0].participant.id : null;
      const order = st.map((x) => x.participant.id);
      const counts: Record<string, number> = {};
      for (const x of st) counts[x.participant.id] = x.count;
      weeks.push({ weekKey: wk, championId: champion, order, counts, decidedAt });
      const wday = (i: number) => addDays(wk, i);
      for (const p of participants) {
        if (startDay(p) > friday) continue;
        const g = games.get(p.id)!;
        const k = (id: string) => "w:" + id + ":" + p.id + ":" + wk;
        const base = { participantId: p.id, at: decidedAt, day: friday, weekKey: wk };
        const workedDays: DateKey[] = [];
        let workdaysInWeek = 0;
        for (let i = 0; i < 7; i++) {
          const d = wday(i);
          if (isWorkday(d) && d >= startDay(p)) {
            workdaysInWeek++;
            if (!isAbsent(p.id, d)) workedDays.push(d);
          }
        }
        const absentWeek = workedDays.length === 0;
        let closesWeek = 0;
        for (let i = 0; i < 7; i++) closesWeek += (closesByDay.get(p.id)!.get(wday(i)) || []).length;
        const rejWeek = (rejectsByWeek.get(p.id)!.get(wk) || []).length;
        const dr = drought.get(p.id) || { lost: 0, frozen: false };

        if (champion === p.id) {
          const wasWithout = g.weeksWithoutWin;
          g.streak++;
          g.bestStreak = Math.max(g.bestStreak, g.streak);
          g.totalWins++;
          g.level = Math.min(maxLevel, g.level + 1);
          g.maxLevel = Math.max(g.maxLevel, g.level);
          g.weeksWithoutWin = 0;
          drought.set(p.id, { lost: 0, frozen: false });
          g.levelHistory.push({ weekKey: wk, level: g.level, result: "venceu" });
          for (const def of ofType("nivel")) if (num(def.rule.params.nivel, 0) === g.level) add({ key: k(def.id), achievementId: def.id, ...base });
          for (const def of ofType("fenix")) if (wasWithout >= num(def.rule.params.semanas, 3)) add({ key: k(def.id), achievementId: def.id, ...base });
          for (const def of ofType("intocavel")) if (rejWeek === 0) add({ key: k(def.id), achievementId: def.id, ...base });
          for (const def of ofType("do_nada_ao_topo")) if (lastInWeek.has(p.id + "|" + wk)) add({ key: k(def.id), achievementId: def.id, ...base });
          for (const def of ofType("vitorias_total")) if (g.totalWins === num(def.rule.params.qtd, 5)) add({ key: k(def.id), achievementId: def.id, ...base });
          for (const def of ofType("sequencia_vitorias")) if (g.streak === num(def.rule.params.qtd, 3)) add({ key: k(def.id), achievementId: def.id, ...base });
        } else if (absentWeek) {
          g.levelHistory.push({ weekKey: wk, level: g.level, result: "ausente" });
        } else if (champion === null) {
          g.levelHistory.push({ weekKey: wk, level: g.level, result: "sem-campeao" });
        } else {
          g.streak = 0;
          g.weeksWithoutWin++;
          if (g.weeksWithoutWin >= grace && g.level > 0) {
            const lost = Math.min(g.level, perWeek);
            g.level -= lost;
            dr.lost += lost;
          }
          for (const def of ofType("niveis_perdidos")) {
            if (!dr.frozen && dr.lost >= num(def.rule.params.niveis, 3)) {
              add({ key: k(def.id), achievementId: def.id, ...base });
              dr.frozen = true;
            }
          }
          drought.set(p.id, dr);
          g.levelHistory.push({ weekKey: wk, level: g.level, result: "perdeu" });
        }

        if (absentWeek) continue;
        // Semanais negativas / humorísticas
        for (const def of ofType("semana_zerada")) if (closesWeek === 0 && workedDays.length === workdaysInWeek && workdaysInWeek > 0) add({ key: k(def.id), achievementId: def.id, ...base });
        for (const def of ofType("semanas_sem_fechar")) {
          const z = closesWeek === 0 ? (zeroWeeks.get(p.id + def.id) || 0) + 1 : 0;
          if (z >= num(def.rule.params.semanas, 2)) {
            add({ key: k(def.id), achievementId: def.id, ...base });
            zeroWeeks.set(p.id + def.id, 0);
          } else zeroWeeks.set(p.id + def.id, z);
        }
        for (const def of ofType("vice_seguido")) {
          const v = champion && order[1] === p.id ? (vice.get(p.id + def.id) || 0) + 1 : 0;
          if (v >= num(def.rule.params.semanas, 3)) {
            add({ key: k(def.id), achievementId: def.id, ...base });
            vice.set(p.id + def.id, 0);
          } else vice.set(p.id + def.id, v);
        }
        for (const def of ofType("montanha_russa")) {
          if (prevChampion === p.id && order.length >= 3 && order[order.length - 1] === p.id) add({ key: k(def.id), achievementId: def.id, ...base });
        }
      }
      prevChampion = champion;
    }
    const lastWeek = weeks[weeks.length - 1];
    if (lastWeek && lastWeek.championId) {
      const g = games.get(lastWeek.championId);
      if (g) g.lastWeekChampion = true;
    }
  }

  // Rejeitados na semana (vale também para a semana em andamento)
  for (const p of participants) {
    for (const [wk, list] of Array.from(rejectsByWeek.get(p.id)!.entries())) {
      for (const def of ofType("rejeitados_semana")) {
        const q = num(def.rule.params.qtd, 3);
        if (list.length >= q) {
          const at = list.slice().sort((a, b) => a - b)[q - 1]!;
          add({ key: "w:" + def.id + ":" + p.id + ":" + wk, achievementId: def.id, participantId: p.id, at, day: dateKeyAt(at, tz), weekKey: wk });
        }
      }
    }
  }

  // ------------------------------------------------------------ sequência de chamados (histórico todo)
  for (const p of participants) {
    const seq = seqOf.get(p.id)!;
    const g = games.get(p.id)!;
    let closed = 0;
    let rejected = 0;
    let runC = 0;
    let runR = 0;
    for (const ev of seq) {
      const day = dateKeyAt(ev.t, tz);
      const kk = (id: string, n: number) => "h:" + id + ":" + p.id + ":" + n;
      if (ev.type === "c") {
        closed++;
        runC++;
        runR = 0;
        for (const def of ofType("sem_rejeicao")) {
          if (rejected === 0 && closed === num(def.rule.params.min, 10)) add({ key: kk(def.id, 1), achievementId: def.id, participantId: p.id, at: ev.t, day });
        }
        for (const def of ofType("sequencia_sem_rejeicao")) {
          const q = num(def.rule.params.qtd, 20);
          if (runC > 0 && runC % q === 0) add({ key: kk(def.id, closed), achievementId: def.id, participantId: p.id, at: ev.t, day });
        }
      } else {
        rejected++;
        runR++;
        runC = 0;
        for (const def of ofType("rejeitados_seguidos")) {
          const q = num(def.rule.params.qtd, 3);
          if (runR % q === 0) add({ key: kk(def.id, rejected), achievementId: def.id, participantId: p.id, at: ev.t, day });
        }
      }
      for (const def of ofType("total_validos")) {
        if (closed - rejected === num(def.rule.params.qtd, 50) && ev.type === "c") add({ key: kk(def.id, 1), achievementId: def.id, participantId: p.id, at: ev.t, day });
      }
    }
    g.closed = closed;
    g.rejected = rejected;
    g.valid = Math.max(0, closed - rejected);
    g.approval = closed > 0 ? Math.max(0, closed - rejected) / closed : null;

    // Dias trabalhados seguidos sem fechar
    for (const def of ofType("dias_sem_fechar")) {
      const lim = num(def.rule.params.dias, 3);
      let run = 0;
      for (let d = startDay(p); d <= today; d = addDays(d, 1)) {
        if (!worked(p, d) || !dayEnded(d)) continue;
        if ((closesByDay.get(p.id)!.get(d) || []).length === 0) {
          run++;
          if (run >= lim) {
            add({ key: "d:" + def.id + ":" + p.id + ":" + d, achievementId: def.id, participantId: p.id, at: dayEnd(d), day: d });
            run = 0;
          }
        } else run = 0;
      }
    }
  }

  // ------------------------------------------------------------ funcionário do mês
  const mesDefs = ofType("mes");
  if (mesDefs.length && active.length) {
    const months = new Set<string>();
    for (const [, m] of Array.from(closesByDay.entries())) for (const d of Array.from(m.keys())) months.add(d.slice(0, 7));
    for (const ym of Array.from(months).sort()) {
      const { year, month } = parseDateKey(ym + "-01");
      const next = month === 12 ? toDateKey(year + 1, 1, 1) : toDateKey(year, month + 1, 1);
      const endAt = zonedTimeToInstant(next, "00:00", tz);
      if (now < endAt) continue;
      let best: { id: string; valid: number; rej: number } | null = null;
      for (const p of active) {
        const seq = seqOf.get(p.id)!.filter((e) => dateKeyAt(e.t, tz).slice(0, 7) === ym);
        const c = seq.filter((e) => e.type === "c").length;
        const r = seq.length - c;
        const v = c - r;
        if (v > 0 && (!best || v > best.valid || (v === best.valid && r < best.rej))) best = { id: p.id, valid: v, rej: r };
      }
      if (best) {
        const lastDay = addDays(next, -1);
        for (const def of mesDefs) add({ key: "m:" + def.id + ":" + best.id + ":" + ym, achievementId: def.id, participantId: best.id, at: endAt - 1, day: lastDay });
      }
    }
  }

  // ------------------------------------------------------------ emblema repetido (precisa dos emblemas diários)
  for (const def of ofType("emblema_repetido")) {
    const target = str(def.rule.params.emblema, "tartaruga");
    const need = num(def.rule.params.dias, 5);
    for (const p of participants) {
      const list = Array.from(occ.values())
        .filter((o) => o.achievementId === target && o.participantId === p.id)
        .sort((a, b) => a.at - b.at);
      if (list.length >= need) {
        const o = list[need - 1]!;
        add({ key: "h:" + def.id + ":" + p.id + ":1", achievementId: def.id, participantId: p.id, at: o.at, day: o.day });
      }
    }
  }

  // ------------------------------------------------------------ correções do administrador (auditoria)
  const audit = input.audit.slice().sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const undone = new Set(audit.filter((a) => a.action === "desfazer" && a.targetKey).map((a) => a.targetKey!));
  for (const a of audit) {
    if (undone.has(a.id)) continue;
    if (a.action === "revogar" && a.targetKey) occ.delete(a.targetKey);
    if (a.action === "conceder" && a.achievementId && a.participantId && byId.has(a.achievementId)) {
      const at = Date.parse(a.createdAt);
      add({ key: "m:" + a.id, achievementId: a.achievementId, participantId: a.participantId, at, day: a.day || dateKeyAt(at, tz), weekKey: a.weekKey, manual: true });
    }
  }

  // ------------------------------------------------------------ resumo por pessoa
  const all = Array.from(occ.values()).filter((o) => byId.has(o.achievementId) && games.has(o.participantId)).sort((a, b) => a.at - b.at);
  for (const o of all) {
    const g = games.get(o.participantId)!;
    g.occurrences.push(o);
    const s = g.summaries.get(o.achievementId);
    if (s) {
      s.count++;
      s.last = o.at;
    } else g.summaries.set(o.achievementId, { achievementId: o.achievementId, count: 1, first: o.at, last: o.at });
    if (o.day === today && byId.get(o.achievementId)!.kind === "emblema") g.todayBadges.push(o.achievementId);
  }
  for (const g of Array.from(games.values())) {
    g.todayBadges.sort((a, b) => RARITY_RANK[byId.get(b)!.rarity]! - RARITY_RANK[byId.get(a)!.rarity]!);
    const fl = catalog.find((d) => d.rule.type === "sem_rejeicao");
    g.fichaLimpaActive = !!fl && g.summaries.has(fl.id) && g.rejected === 0;
  }

  return { catalog, byId, occurrences: all, participants: games, weeks, today };
}

/** Status de uma conquista para a pessoa (para a galeria). */
export function achievementStatus(def: AchievementDef, g: ParticipantGame): "ativa" | "inativa" | "conquistada" | "bloqueada" {
  const s = g.summaries.get(def.id);
  if (!s) return "bloqueada";
  if (def.rule.type === "sem_rejeicao") return g.fichaLimpaActive ? "ativa" : "inativa";
  return "conquistada";
}
