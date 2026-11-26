import { describe, expect, it } from "vitest";
import type { Collaborator } from "@/domain/types";
import { birthdaysOn, daysUntilBirthday, isBirthdayOn, nextBirthdayDate } from "@/engines/birthdays";

const BASE = { createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };

function collab(id: string, month: number, day: number, active = true): Collaborator {
  return { ...BASE, id, fullName: id, displayName: id, birthdayMonth: month, birthdayDay: day, department: "TI", active };
}

describe("aniversários", () => {
  it("encontra pelo dia/mês, ignora inativos e ordena por nome", () => {
    const list = [collab("Bruno", 11, 23), collab("Ana", 11, 23), collab("Caio", 11, 23, false), collab("Dani", 11, 24)];
    expect(birthdaysOn(list, "2026-11-23").map((c) => c.id)).toEqual(["Ana", "Bruno"]);
  });

  it("29/02 comemora em 28/02 em ano não bissexto", () => {
    const c = collab("Leap", 2, 29);
    expect(isBirthdayOn(c, "2027-02-28")).toBe(true);
    expect(isBirthdayOn(c, "2028-02-28")).toBe(false);
    expect(isBirthdayOn(c, "2028-02-29")).toBe(true);
  });

  it("próximo aniversário atravessa a virada do ano", () => {
    const c = collab("Ano", 1, 5);
    expect(nextBirthdayDate(c, "2026-12-30")).toBe("2027-01-05");
    expect(daysUntilBirthday(c, "2026-12-30")).toBe(6);
    expect(daysUntilBirthday(c, "2027-01-05")).toBe(0);
  });
});
