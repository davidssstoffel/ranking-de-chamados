import { afterEach, describe, expect, it, vi } from "vitest";
import { getSnapshot, now, setTimeOffset, subscribe } from "@/lib/time/clock";
import { createId } from "@/lib/utils/id";

afterEach(() => {
  setTimeOffset(0);
  vi.useRealTimers();
});

describe("relógio central", () => {
  it("emite a cada segundo alinhado e para quando não há inscritos", () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 10, 23, 12, 0, 0, 400));
    const seen: number[] = [];
    const off = subscribe(() => seen.push(getSnapshot()));
    vi.advanceTimersByTime(3000);
    off();
    const count = seen.length;
    vi.advanceTimersByTime(5000);
    expect(seen.length).toBe(count); // sem vazamento de timer
    expect(seen[0]! % 1000).toBe(0);
    expect(seen.length).toBeGreaterThanOrEqual(3);
  });

  it("após 'suspensão' (salto do relógio do sistema) usa o horário real, não um contador", () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 10, 23, 12, 0, 0));
    const off = subscribe(() => undefined);
    // Simula o tablet dormindo 2 h: o relógio do sistema avança sem timers rodarem.
    vi.setSystemTime(Date.UTC(2026, 10, 23, 14, 0, 0));
    vi.advanceTimersByTime(1100);
    expect(getSnapshot()).toBe(Date.UTC(2026, 10, 23, 14, 0, 1));
    off();
  });

  it("deslocamento de tempo (modo demonstração) afeta só o relógio do app", () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 10, 23, 12, 0, 0));
    setTimeOffset(60 * 60 * 1000);
    expect(now()).toBe(Date.UTC(2026, 10, 23, 13, 0, 0));
    expect(Date.now()).toBe(Date.UTC(2026, 10, 23, 12, 0, 0));
  });
});

describe("IDs", () => {
  it("gera UUID v4 único", () => {
    const ids = new Set(Array.from({ length: 500 }, createId));
    expect(ids.size).toBe(500);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
