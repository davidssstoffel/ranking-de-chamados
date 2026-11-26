import { describe, expect, it } from "vitest";
import type { RankingEntry, RankingParticipant } from "@/domain/types";
import { countFor, isCongratsTime, latestHighlights, moveHistory, pastWinners, standings, weekOf } from "@/engines/ranking";
import { zonedTimeToInstant } from "@/lib/time/zoned";

const TZ = "America/Sao_Paulo";
const at = (d: string, t: string) => zonedTimeToInstant(d, t, TZ);

const p = (id: string, name: string, sortOrder = 0): RankingParticipant => ({
  id, name, color: "#38bdf8", active: true, sortOrder, createdAt: "", updatedAt: "",
});
let seq = 0;
const e = (participantId: string, weekKey: string, delta: number, when: number): RankingEntry => ({
  id: "e" + ++seq, participantId, weekKey, delta, createdAt: new Date(when).toISOString(), updatedAt: new Date(when).toISOString(),
});

describe("semana do ranking (sábado 00:00 → sexta 23:00)", () => {
  // 2026-11-27 é sexta; 2026-11-21 sábado; 2026-11-28 sábado.
  it("de sábado a sexta 22:59 é a mesma semana", () => {
    expect(weekOf(at("2026-11-21", "00:00"), TZ).key).toBe("2026-11-21");
    expect(weekOf(at("2026-11-24", "15:00"), TZ).key).toBe("2026-11-21");
    expect(weekOf(at("2026-11-27", "22:59"), TZ).key).toBe("2026-11-21");
  });
  it("sexta 23:00 zera: já é a semana do sábado seguinte", () => {
    expect(weekOf(at("2026-11-27", "23:00"), TZ).key).toBe("2026-11-28");
    expect(weekOf(at("2026-11-28", "08:00"), TZ).key).toBe("2026-11-28");
  });
  it("sabe quando zera", () => {
    const w = weekOf(at("2026-11-24", "15:00"), TZ);
    expect(w.friday).toBe("2026-11-27");
    expect(w.resetsAt).toBe(at("2026-11-27", "23:00"));
  });
});

describe("placar", () => {
  const ana = p("ana", "Ana", 1);
  const bia = p("bia", "Bia", 2);
  const cris = p("cris", "Cris", 3);
  const W = "2026-11-21";

  it("soma, ordena e conta o de hoje", () => {
    const entries = [
      e("ana", W, 1, at("2026-11-23", "09:00")),
      e("ana", W, 1, at("2026-11-24", "09:00")),
      e("bia", W, 1, at("2026-11-24", "10:00")),
      e("bia", W, 5, at("2026-11-24", "11:00")), // ajuste (total digitado)
      e("cris", "2026-11-14", 9, at("2026-11-14", "10:00")), // outra semana
    ];
    const s = standings([ana, bia, cris], entries, W, "2026-11-24", TZ);
    expect(s.map((x) => [x.participant.id, x.count, x.today, x.position])).toEqual([
      ["bia", 6, 6, 1],
      ["ana", 2, 1, 2],
      ["cris", 0, 0, 3],
    ]);
  });

  it("empate: na frente quem chegou primeiro", () => {
    const entries = [e("bia", W, 1, at("2026-11-24", "09:00")), e("ana", W, 1, at("2026-11-24", "10:00"))];
    expect(standings([ana, bia], entries, W, "2026-11-24", TZ)[0]!.participant.id).toBe("bia");
  });

  it("nunca fica negativo; −1 a mais não 'guarda' saldo", () => {
    const entries = [e("ana", W, -1, at("2026-11-24", "09:00")), e("ana", W, 1, at("2026-11-24", "10:00"))];
    expect(countFor(entries, "ana", W)).toBe(1);
  });

  it("inativos não aparecem; histórico mostra os campeões anteriores", () => {
    const entries = [
      e("cris", "2026-11-14", 9, at("2026-11-14", "10:00")),
      e("ana", "2026-11-14", 3, at("2026-11-14", "10:00")),
      e("ana", W, 1, at("2026-11-24", "10:00")),
    ];
    const s = standings([ana, { ...cris, active: false }], entries, W, "2026-11-24", TZ);
    expect(s.map((x) => x.participant.id)).toEqual(["ana"]);
    expect(pastWinners([ana, { ...cris, active: false }], entries, W, TZ)).toEqual([
      { weekKey: "2026-11-14", name: "Cris", participantId: "cris", count: 9 },
    ]);
  });
});

describe("parabéns de sexta", () => {
  it("só sexta, da hora configurada até 23:00", () => {
    expect(isCongratsTime(at("2026-11-27", "16:59"), TZ, 17)).toBe(false);
    expect(isCongratsTime(at("2026-11-27", "17:00"), TZ, 17)).toBe(true);
    expect(isCongratsTime(at("2026-11-27", "22:59"), TZ, 17)).toBe(true);
    expect(isCongratsTime(at("2026-11-27", "23:00"), TZ, 17)).toBe(false);
    expect(isCongratsTime(at("2026-11-26", "18:00"), TZ, 17)).toBe(false);
  });
});

describe("histórico de ultrapassagens", () => {
  const W = "2026-11-21";
  const maria = p("maria", "Maria", 1);
  const joao = p("joao", "João", 2);
  const pedro = p("pedro", "Pedro", 3);
  const t = (h: string) => at("2026-11-24", h);

  it("gera liderança, queda e subida com quantidade de chamados", async () => {
    const entries = [
      e("joao", W, 1, t("08:00")), // abre o placar
      e("joao", W, 1, t("08:10")),
      e("maria", W, 1, t("09:00")),
      e("maria", W, 1, t("09:05")),
      e("maria", W, 1, t("09:10")), // 3 x 2 → Maria lidera
      ...[0, 1, 2, 3, 4].map((i) => e("pedro", W, 1, t("10:0" + i))), // Pedro 5 → passa a Maria e lidera
      e("joao", W, 1, t("11:00")), // João 3 x Maria 3 (Maria chegou antes) → nada
      e("joao", W, 1, t("11:01")), // João 4 → passa a Maria: sobe para 2º
    ];
    const ev = moveHistory([maria, joao, pedro], entries, W).reverse().map((x) => x.text);
    expect(ev).toEqual([
      "João abriu o placar da semana!",
      "Maria ultrapassou João e assumiu a liderança!",
      "João caiu para 2º lugar.",
      "Pedro ultrapassou Maria e assumiu a liderança!",
      "Maria caiu para 2º lugar.",
      "João fechou 2 chamados e subiu uma posição, ultrapassando Maria (agora 2º).",
      "Maria perdeu a posição para João e caiu para 3º.",
    ]);
  });

  it("ajuste para baixo gera 'caiu'", () => {
    const entries = [e("maria", W, 2, t("08:00")), e("joao", W, 1, t("09:00")), e("maria", W, -2, t("10:00"))];
    const ev = moveHistory([maria, joao], entries, W).map((x) => x.text);
    expect(ev[0]).toBe("Maria caiu para 2º lugar.");
  });

  it("ids estáveis (não repetem o aviso a cada recarga)", () => {
    const entries = [e("maria", W, 1, t("08:00")), e("joao", W, 2, t("09:00"))];
    const a = moveHistory([maria, joao], entries, W).map((x) => x.id);
    const b = moveHistory([maria, joao], entries, W).map((x) => x.id);
    expect(a).toEqual(b);
  });
});

describe("chamado rejeitado", () => {
  const W = "2026-11-21";
  const maria = p("maria", "Maria", 1);
  const joao = p("joao", "João", 2);
  const t = (h: string) => at("2026-11-24", h);
  const rej = (id: string, when: number): RankingEntry => ({ ...e(id, W, -1, when), kind: "rejeitado" });

  it("tira 1 do placar, conta os rejeitados e gera o destaque", () => {
    const entries = [e("maria", W, 1, t("08:00")), e("maria", W, 1, t("08:05")), e("joao", W, 2, t("09:00")), rej("maria", t("10:00"))];
    const s = standings([maria, joao], entries, W, "2026-11-24", TZ);
    expect(s.map((x) => [x.participant.id, x.count, x.rejectedToday])).toEqual([["joao", 2, 0], ["maria", 1, 1]]);
    const ev = moveHistory([maria, joao], entries, W);
    expect(ev.slice(0, 2).map((x) => x.text)).toEqual(["João assumiu a liderança!", "Maria teve 1 chamado rejeitado e caiu para 2º lugar."]);
    const hl = latestHighlights(ev);
    expect(hl.get("maria")!.short).toBe("teve 1 chamado rejeitado e caiu para 2º lugar.");
  });

  it("rejeitado sem mudar de posição ainda aparece", () => {
    const entries = [e("maria", W, 5, t("08:00")), e("joao", W, 1, t("09:00")), rej("maria", t("10:00"))];
    expect(moveHistory([maria, joao], entries, W)[0]!.text).toBe("Maria teve 1 chamado rejeitado.");
  });
});
