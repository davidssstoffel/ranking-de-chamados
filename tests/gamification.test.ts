import { describe, expect, it } from "vitest";
import type { Absence, GamificationAudit, RankingEntry, RankingParticipant } from "@/domain/types";
import { createDefaultGamificationSettings } from "@/config/gamification";
import { computeGamification, type GamificationInput } from "@/engines/gamification";
import { standings, weekOf } from "@/engines/ranking";
import { addDays, zonedTimeToInstant } from "@/lib/time/zoned";

const TZ = "America/Sao_Paulo";
const at = (d: string, t: string) => zonedTimeToInstant(d, t, TZ);
const START = "2026-11-23T03:00:00.000Z"; // segunda 23/11 00:00 em São Paulo
const p = (id: string, name: string, sortOrder = 0): RankingParticipant => ({ id, name, color: "#fff", active: true, sortOrder, createdAt: START, updatedAt: START });
let seq = 0;
const e = (pid: string, d: string, t: string, delta = 1, kind?: "rejeitado"): RankingEntry => {
  const when = at(d, t);
  const iso = new Date(when).toISOString();
  return { id: "e" + ++seq, participantId: pid, weekKey: weekOf(when, TZ).key, delta, createdAt: iso, updatedAt: iso, ...(kind ? { kind } : {}) };
};
const ana = p("ana", "Ana", 1);
const bia = p("bia", "Bia", 2);
const cris = p("cris", "Cris", 3);

function run(over: Partial<GamificationInput> & { entries: RankingEntry[]; now: number }) {
  return computeGamification({
    participants: [ana, bia, cris],
    settings: createDefaultGamificationSettings(""),
    absences: [],
    audit: [],
    timeZone: TZ,
    ...over,
  });
}
const ids = (r: ReturnType<typeof run>, pid: string, day?: string) =>
  r.participants.get(pid)!.occurrences.filter((o) => !day || o.day === day).map((o) => o.achievementId).sort();

describe("emblemas diários", () => {
  const D = "2026-11-23"; // segunda
  it("quantidade: só o maior; Flash, Café, Apagador, Tartaruga", () => {
    const entries = [
      e("ana", D, "08:30"), e("ana", D, "08:40"), e("ana", D, "08:50"), // 3 em 20 min → Flash
      e("ana", D, "09:30"), e("ana", D, "10:00"), // 5 antes do meio-dia, 5 em 2h → Café, Apagador
      e("ana", D, "14:00"), // lacuna > 3h → Tartaruga
    ];
    const r = run({ entries, now: at(D, "15:00") });
    expect(ids(r, "ana", D)).toEqual(["apagador", "cafe", "flash", "ninja", "tartaruga"]);
    // 6 chamados = Ninja; Juninho, Dinossauro e Mago não aparecem junto (só o maior)
    expect(r.participants.get("ana")!.todayBadges).not.toContain("mago");
  });

  it("Fantasma só depois do fim do expediente; não conta em férias, folga nem feriado", () => {
    const entries = [e("ana", D, "09:00")];
    expect(ids(run({ entries, now: at(D, "17:00") }), "bia", D)).toEqual([]);
    expect(ids(run({ entries, now: at(D, "18:30") }), "bia", D)).toEqual(["fantasma"]);
    const ferias: Absence = { id: "a1", participantId: "bia", from: D, to: D, reason: "ferias", createdAt: "", updatedAt: "" };
    expect(ids(run({ entries, now: at(D, "18:30"), absences: [ferias] }), "bia", D)).toEqual([]);
    const settings = { ...createDefaultGamificationSettings(""), holidays: [D] };
    expect(ids(run({ entries, now: at(D, "18:30"), settings }), "bia", D)).toEqual([]);
  });

  it("Sobrevivente: primeiro chamado na última hora", () => {
    const r = run({ entries: [e("cris", D, "17:20")], now: at(D, "18:30") });
    expect(ids(r, "cris", D)).toContain("sobrevivente");
  });

  it("Agente do Caos e Foguete: do último ao primeiro passando 2 (3 com mais gente)", () => {
    const dan = p("dan", "Dan", 4);
    const entries = [
      e("ana", D, "08:10"), e("bia", D, "08:20"), e("dan", D, "08:25"), // Cris é o único último (0)
      e("cris", D, "09:00"), e("cris", D, "09:05"), // passa Ana, Bia e Dan → 1º
    ];
    const r = run({ participants: [ana, bia, cris, dan], entries, now: at(D, "10:00") });
    expect(ids(r, "cris", D)).toEqual(expect.arrayContaining(["caos", "foguete"]));
  });
});

describe("campeão semanal, níveis e perda de progresso", () => {
  // Semanas (sábado → sexta): W1=21/11, W2=28/11, W3=05/12, W4=12/12, W5=19/12, W6=26/12
  const W = (n: number) => addDays("2026-11-23", 7 * (n - 1)); // segunda de cada semana
  const sexta = (n: number) => addDays(W(n), 4);

  it("exemplo do pedido: David 6 x Gustavo 4 — campeão mesmo sem fechar na sexta", () => {
    const david = p("david", "David", 1);
    const gus = p("gus", "Gustavo", 2);
    const dias = [W(1), addDays(W(1), 1), addDays(W(1), 2), addDays(W(1), 3)];
    const entries = [
      e("david", dias[0]!, "09:00"), e("gus", dias[0]!, "09:00"), e("gus", dias[0]!, "10:00"),
      e("david", dias[1]!, "09:00"), e("david", dias[1]!, "10:00"), e("gus", dias[1]!, "11:00"),
      e("david", dias[2]!, "09:00"), e("david", dias[2]!, "10:00"),
      e("david", dias[3]!, "09:00"), e("gus", dias[3]!, "11:00"),
    ];
    const before = run({ participants: [david, gus], entries, now: at(sexta(1), "17:59") });
    expect(before.weeks).toHaveLength(0); // ainda não apurou (expediente não acabou)
    const r = run({ participants: [david, gus], entries, now: at(sexta(1), "18:00") });
    expect(r.weeks[0]).toMatchObject({ championId: "david" });
    expect(r.participants.get("david")).toMatchObject({ level: 1, totalWins: 1, streak: 1 });
    expect(ids(r, "david")).toContain("nivel-1");
  });

  it("empate: padrão = quem chegou primeiro; configurável para menos rejeitados", () => {
    const entries = [
      e("ana", W(1), "09:00"), e("ana", W(1), "09:10"), e("ana", W(1), "09:20"), e("ana", W(1), "09:30", -1, "rejeitado"),
      e("bia", W(1), "10:00"), e("bia", W(1), "10:10"),
    ]; // Ana 2 (1 rejeitado, chegou ao 2 antes? não: chegou ao 2 às 09:30); Bia 2 às 10:10
    const r1 = run({ entries, now: at(sexta(1), "19:00") });
    expect(r1.weeks[0]!.championId).toBe("ana");
    const settings = { ...createDefaultGamificationSettings(""), tieBreak: "menos-rejeitados" as const };
    expect(run({ entries, now: at(sexta(1), "19:00"), settings }).weeks[0]!.championId).toBe("bia");
  });

  it("vitórias seguidas sobem de nível; 2 semanas sem vencer perde 1; cada nova semana perde mais 1; recupera vencendo", () => {
    const entries: RankingEntry[] = [];
    const win = (pid: string, n: number) => entries.push(e(pid, W(n), "09:00"), e(pid, W(n), "09:30"));
    win("ana", 1); win("ana", 2); win("ana", 3); // Ana nível 3
    win("bia", 4); win("bia", 5); win("bia", 6); win("bia", 7); // Ana perde 4,5,6,7
    win("ana", 8);
    const r = run({ entries, now: at(sexta(8), "19:00") });
    const a = r.participants.get("ana")!;
    expect(a.levelHistory.map((h) => h.level)).toEqual([1, 2, 3, 3, 2, 1, 0, 1]);
    expect(a).toMatchObject({ level: 1, maxLevel: 3, bestStreak: 3, streak: 1, totalWins: 4 });
    expect(ids(r, "ana")).toEqual(expect.arrayContaining(["nivel-1", "nivel-2", "nivel-3", "fenix", "modo-geladeira"]));
    expect(ids(r, "bia")).toEqual(expect.arrayContaining(["nivel-1", "nivel-2", "nivel-3", "nivel-4"]));
    // Medalhas antigas continuam no histórico mesmo após perder nível
    expect(a.summaries.get("nivel-3")!.count).toBe(1);
  });

  it("semana de férias integral não faz perder nível; semana sem chamados não tem campeão", () => {
    const entries = [e("ana", W(1), "09:00"), e("ana", W(1), "09:30"), e("bia", W(2), "09:00"), e("bia", W(3), "09:00")];
    const ferias: Absence = { id: "f", participantId: "ana", from: addDays(W(2), -2), to: addDays(W(3), 4), reason: "ferias", createdAt: "", updatedAt: "" };
    const r = run({ entries, now: at(sexta(4), "19:00"), absences: [ferias] });
    const a = r.participants.get("ana")!;
    expect(a.levelHistory.map((h) => h.result)).toEqual(["venceu", "ausente", "ausente", "sem-campeao"]);
    expect(a.level).toBe(1);
    expect(r.weeks[3]!.championId).toBeNull();
  });
});

describe("rejeições e medalhas históricas", () => {
  const D = "2026-11-24";
  it("CEO do Retrabalho, CTRL+Z, Ficha Limpa (ativa → inativa) e nada disso mexe no placar", () => {
    const entries: RankingEntry[] = [];
    for (let i = 0; i < 10; i++) entries.push(e("ana", D, "08:" + String(10 + i * 2)));
    const r1 = run({ entries, now: at(D, "12:00") });
    expect(r1.participants.get("ana")!.fichaLimpaActive).toBe(true);
    entries.push(e("ana", D, "13:00", -1, "rejeitado"), e("ana", D, "13:10", -1, "rejeitado"), e("ana", D, "13:20", -1, "rejeitado"));
    const r2 = run({ entries, now: at(D, "14:00") });
    const g = r2.participants.get("ana")!;
    expect(ids(r2, "ana")).toEqual(expect.arrayContaining(["ceo-retrabalho", "ctrl-z", "ficha-limpa"]));
    expect(g.fichaLimpaActive).toBe(false); // continua no histórico, mas inativa
    expect(g).toMatchObject({ closed: 10, rejected: 3, valid: 7 });
    expect(g.approval).toBeCloseTo(0.7);
    // placar do ranking: 10 − 3 = 7, sem influência das conquistas
    expect(standings([ana], entries, weekOf(at(D, "14:00"), TZ).key, D, TZ)[0]!.count).toBe(7);
  });

  it("Guardião da Cadeira: 3 dias trabalhados seguidos sem fechar", () => {
    const r = run({ entries: [e("ana", "2026-11-23", "09:00")], now: at("2026-11-26", "19:00") });
    expect(ids(r, "bia").filter((x) => x === "guardiao-cadeira")).toHaveLength(1);
  });

  it("conquistas negativas podem ser desligadas em bloco", () => {
    const settings = { ...createDefaultGamificationSettings(""), negativesEnabled: false };
    const r = run({ entries: [e("ana", "2026-11-23", "09:00")], now: at("2026-11-26", "19:00"), settings });
    expect(ids(r, "bia")).toEqual([]);
  });
});

describe("idempotência, reprocessamento e auditoria", () => {
  const D = "2026-11-23";
  const entries = [e("ana", D, "08:30"), e("ana", D, "08:40"), e("ana", D, "08:50")];
  it("calcular de novo dá o mesmo resultado, sem duplicar", () => {
    const a = run({ entries, now: at(D, "19:00") }).occurrences.map((o) => o.key);
    const b = run({ entries: entries.concat([]), now: at(D, "19:00") }).occurrences.map((o) => o.key);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(a.length);
  });
  it("revogar, conceder e desfazer", () => {
    const base = run({ entries, now: at(D, "19:00") });
    const flash = base.occurrences.find((o) => o.achievementId === "flash")!;
    const audit: GamificationAudit[] = [
      { id: "a1", action: "revogar", targetKey: flash.key, participantId: "ana", reason: "teste", createdAt: "2026-11-23T22:00:00.000Z", updatedAt: "" },
      { id: "a2", action: "conceder", achievementId: "intocavel", participantId: "bia", reason: "correção", createdAt: "2026-11-23T22:01:00.000Z", updatedAt: "" },
    ];
    const r = run({ entries, now: at(D, "19:00"), audit });
    expect(ids(r, "ana")).not.toContain("flash");
    expect(ids(r, "bia")).toContain("intocavel");
    const undo: GamificationAudit = { id: "a3", action: "desfazer", targetKey: "a1", reason: "engano", createdAt: "2026-11-23T22:02:00.000Z", updatedAt: "" };
    expect(ids(run({ entries, now: at(D, "19:00"), audit: audit.concat(undo) }), "ana")).toContain("flash");
  });
});
