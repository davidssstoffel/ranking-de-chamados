import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  dateKeyAt,
  daysInMonth,
  diffDays,
  formatTimeOfDay,
  getZonedParts,
  isTimeZoneSupported,
  isValidDateKey,
  isValidTimeOfDay,
  monthGrid,
  parseTimeOfDay,
  weekdayOfKey,
  zonedTimeToInstant,
} from "@/lib/time/zoned";
import { formatDuration, formatLongDate, formatWeekday } from "@/lib/time/format-ptbr";

const SP = "America/Sao_Paulo";

describe("fuso horário", () => {
  it("o processo de teste roda em outro fuso (Tóquio) para provar independência", () => {
    expect(process.env.TZ).toBe("Asia/Tokyo");
  });

  it("decompõe um instante UTC no horário de São Paulo (UTC-3)", () => {
    const p = getZonedParts(Date.UTC(2026, 10, 23, 15, 25, 7), SP);
    expect(p).toEqual({ year: 2026, month: 11, day: 23, hour: 12, minute: 25, second: 7, weekday: 1 });
  });

  it("meia-noite é hora 0 (não 24)", () => {
    expect(getZonedParts(Date.UTC(2026, 0, 1, 3, 0, 0), SP).hour).toBe(0);
  });

  it("converte hora de parede em São Paulo para instante absoluto", () => {
    expect(zonedTimeToInstant("2026-11-23", "09:30", SP)).toBe(Date.UTC(2026, 10, 23, 12, 30));
  });

  it("ida e volta é estável", () => {
    const t = zonedTimeToInstant("2027-02-28", "23:59", SP);
    expect(dateKeyAt(t, SP)).toBe("2027-02-28");
    expect(getZonedParts(t, SP).hour).toBe(23);
  });

  it("trata fusos com horário de verão (Nova York, março)", () => {
    const ny = "America/New_York";
    // 8 mar 2026: DST começa às 02:00 → 10:00 local = 14:00 UTC (UTC-4)
    expect(zonedTimeToInstant("2026-03-08", "10:00", ny)).toBe(Date.UTC(2026, 2, 8, 14, 0));
    // 7 mar 2026: ainda UTC-5
    expect(zonedTimeToInstant("2026-03-07", "10:00", ny)).toBe(Date.UTC(2026, 2, 7, 15, 0));
  });

  it("virada de dia depende do fuso, não do UTC", () => {
    const t = Date.UTC(2026, 11, 1, 2, 0); // 01/12 02:00 UTC = 30/11 23:00 em SP
    expect(dateKeyAt(t, SP)).toBe("2026-11-30");
    expect(dateKeyAt(t, "UTC")).toBe("2026-12-01");
  });

  it("detecta fuso inválido e cai para o fuso do dispositivo", () => {
    expect(isTimeZoneSupported("Mars/Olympus")).toBe(false);
    expect(isTimeZoneSupported(SP)).toBe(true);
    const p = getZonedParts(Date.UTC(2026, 0, 1, 0, 0), "Mars/Olympus");
    expect(p.hour).toBe(9); // Tóquio = UTC+9
  });
});

describe("aritmética de datas de calendário", () => {
  it("vira mês e ano", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addMonths(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(addMonths(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
  });

  it("diferença em dias", () => {
    expect(diffDays("2026-12-30", "2027-01-02")).toBe(3);
  });

  it("dias no mês e dia da semana", () => {
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(weekdayOfKey("2026-11-23")).toBe(1);
  });

  it("validação", () => {
    expect(isValidDateKey("2026-02-29")).toBe(false);
    expect(isValidDateKey("2028-02-29")).toBe(true);
    expect(isValidDateKey("26-1-1")).toBe(false);
    expect(isValidTimeOfDay("23:59")).toBe(true);
    expect(isValidTimeOfDay("24:00")).toBe(false);
    expect(parseTimeOfDay("09:05")).toBe(545);
    expect(formatTimeOfDay(545)).toBe("09:05");
  });

  it("grade mensal tem sempre 42 dias e começa no dia certo", () => {
    const g = monthGrid(2026, 11, 0); // 1/11/2026 é domingo
    expect(g).toHaveLength(42);
    expect(g[0]).toBe("2026-11-01");
    const g2 = monthGrid(2026, 11, 1); // semana começando na segunda
    expect(g2[0]).toBe("2026-10-26");
  });
});

describe("formatação pt-BR", () => {
  it("datas por extenso", () => {
    expect(formatLongDate("2026-11-23")).toBe("23 de novembro de 2026");
    expect(formatWeekday("2026-11-23")).toBe("Segunda-feira");
  });

  it("durações", () => {
    expect(formatDuration(30_000)).toBe("menos de 1 min");
    expect(formatDuration(14 * 60_000)).toBe("14 min");
    expect(formatDuration(65 * 60_000)).toBe("1 h 05 min");
  });
});
