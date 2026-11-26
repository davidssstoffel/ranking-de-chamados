import { describe, expect, it } from "vitest";
import type { Collaborator } from "@/domain/types";
import { currentWindow, getCelebrationState, nextCelebrationToday } from "@/engines/celebration";
import { validateCollaborator } from "@/domain/validation";
import { zonedTimeToInstant } from "@/lib/time/zoned";

const SP = "America/Sao_Paulo";
const at = (day: string, time: string, sec = 0) => zonedTimeToInstant(day, time, SP) + sec * 1000;
const person = (id: string, month: number, day: number, active = true): Collaborator => ({
  createdAt: "", updatedAt: "", id, fullName: id + " Silva", displayName: id, birthdayMonth: month, birthdayDay: day, department: "TI", active,
});
const ana = person("Ana", 11, 23);
const bruno = person("Bruno", 11, 23);
const carla = person("Carla", 11, 24);

describe("janelas de comemoração", () => {
  it("dura exatamente 5 minutos a partir da hora cheia", () => {
    expect(currentWindow(at("2026-11-23", "09:59", 59), SP)).toBeNull();
    expect(currentWindow(at("2026-11-23", "10:00"), SP)?.key).toBe("2026-11-23T10");
    expect(currentWindow(at("2026-11-23", "10:04", 59), SP)?.key).toBe("2026-11-23T10");
    expect(currentWindow(at("2026-11-23", "10:05"), SP)).toBeNull();
  });

  it("repete a cada hora cheia", () => {
    for (const h of ["08", "09", "13", "23"]) {
      expect(currentWindow(at("2026-11-23", h + ":02"), SP)?.key).toBe("2026-11-23T" + h);
    }
    expect(currentWindow(at("2026-11-23", "13:30"), SP)).toBeNull();
  });

  it("respeita a faixa de horas configurada", () => {
    const range = { startHour: 8, endHour: 18 };
    expect(currentWindow(at("2026-11-23", "07:01"), SP, range)).toBeNull();
    expect(currentWindow(at("2026-11-23", "08:01"), SP, range)).not.toBeNull();
    expect(currentWindow(at("2026-11-23", "18:04"), SP, range)).not.toBeNull();
    expect(currentWindow(at("2026-11-23", "19:01"), SP, range)).toBeNull();
  });
});

describe("estado da comemoração", () => {
  it("só ativa no dia do aniversário", () => {
    expect(getCelebrationState([ana], at("2026-11-23", "10:01"), SP, undefined).active).toBe(true);
    expect(getCelebrationState([ana], at("2026-11-22", "10:01"), SP, undefined).active).toBe(false);
    expect(getCelebrationState([ana], at("2026-11-24", "00:01"), SP, undefined).active).toBe(false);
  });

  it("abrir o painel no meio da janela não reinicia os 5 minutos", () => {
    const s = getCelebrationState([ana], at("2026-11-23", "10:03"), SP, undefined);
    expect(s.active).toBe(true);
    expect(s.remainingMs).toBe(2 * 60 * 1000);
  });

  it("depois de fechada manualmente, não reabre na mesma janela, mas volta na próxima hora", () => {
    const dismissed = "2026-11-23T10";
    expect(getCelebrationState([ana], at("2026-11-23", "10:02"), SP, dismissed).active).toBe(false);
    expect(getCelebrationState([ana], at("2026-11-23", "10:04"), SP, dismissed).active).toBe(false);
    expect(getCelebrationState([ana], at("2026-11-23", "11:00"), SP, dismissed).active).toBe(true);
  });

  it("dois aniversariantes no mesmo dia: comemoração coletiva, mesma duração", () => {
    const s = getCelebrationState([carla, bruno, ana], at("2026-11-23", "15:00"), SP, undefined);
    expect(s.people.map((p) => p.id)).toEqual(["Ana", "Bruno"]);
    expect(s.window?.endsAt).toBe(at("2026-11-23", "15:05"));
  });

  it("inativos não são comemorados", () => {
    expect(getCelebrationState([person("Zé", 11, 23, false)], at("2026-11-23", "10:01"), SP, undefined).active).toBe(false);
  });

  it("recuperação após suspensão: estado vem do horário real", () => {
    // Dormiu às 10:01 (ativa) e acordou às 10:06 → já deve ter encerrado.
    expect(getCelebrationState([ana], at("2026-11-23", "10:01"), SP, undefined).active).toBe(true);
    expect(getCelebrationState([ana], at("2026-11-23", "10:06"), SP, undefined).active).toBe(false);
    // Acordou às 12:00:30 → nova janela ativa.
    expect(getCelebrationState([ana], at("2026-11-23", "12:00", 30), SP, undefined).active).toBe(true);
  });

  it("29/02 comemorado em 28/02 em ano não bissexto", () => {
    const leap = person("Leo", 2, 29);
    expect(getCelebrationState([leap], at("2027-02-28", "09:00"), SP, undefined).active).toBe(true);
  });

  it("próximo horário de comemoração hoje", () => {
    expect(nextCelebrationToday([ana], at("2026-11-23", "10:03"), SP)).toBe(at("2026-11-23", "10:00"));
    expect(nextCelebrationToday([ana], at("2026-11-23", "10:06"), SP)).toBe(at("2026-11-23", "11:00"));
    expect(nextCelebrationToday([ana], at("2026-11-23", "23:10"), SP)).toBeNull();
    expect(nextCelebrationToday([carla], at("2026-11-23", "10:00"), SP)).toBeNull();
  });
});

describe("validação de colaborador", () => {
  const draft = {
    fullName: "  Maria   da Silva ",
    displayName: "",
    birthdayDay: "29",
    birthdayMonth: "2",
    department: "RH",
    jobTitle: "",
    birthdayMessage: "",
    active: true,
  };

  it("sugere nome de exibição e aceita 29/02 sem ano", () => {
    const r = validateCollaborator(draft);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.fullName).toBe("Maria da Silva");
      expect(r.value.displayName).toBe("Maria");
      expect(r.value).not.toHaveProperty("birthYear");
    }
  });

  it("recusa 31/04 e campos obrigatórios vazios", () => {
    const r = validateCollaborator({ ...draft, fullName: "", birthdayDay: "31", birthdayMonth: "4", department: "" });
    expect(Object.keys(r.errors).sort()).toEqual(["birthdayDay", "department", "displayName", "fullName"]);
  });

  it("mantém avatar existente ao editar", () => {
    const r = validateCollaborator(draft, { ...ana, avatarId: "av1" });
    expect(r.ok && r.value.avatarId).toBe("av1");
  });
});

import { daysUntilBirthday, nextBirthdayDate } from "@/engines/birthdays";

describe("próximo aniversário", () => {
  it("hoje, ainda este ano e já no ano que vem", () => {
    expect(daysUntilBirthday(ana, "2026-11-23")).toBe(0);
    expect(daysUntilBirthday(carla, "2026-11-23")).toBe(1);
    expect(nextBirthdayDate(person("Jan", 1, 5), "2026-11-23")).toBe("2027-01-05");
  });
  it("29/02 em ano não bissexto cai em 28/02", () => {
    expect(nextBirthdayDate(person("Leo", 2, 29), "2026-11-23")).toBe("2027-02-28");
    expect(nextBirthdayDate(person("Leo", 2, 29), "2027-03-01")).toBe("2028-02-29");
  });
});
