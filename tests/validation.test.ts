import { describe, expect, it } from "vitest";
import { validateSettings } from "@/domain/validation";
import { MemoryDriver } from "@/storage/drivers/memory-driver";
import { createLocalDataStore } from "@/storage";
import { loadSettings } from "@/storage/settings";

describe("validação de configurações", () => {
  it("configurações: fuso inválido", () => {
    const r = validateSettings(
      { theme: "dark", reducedMotion: false, timeZone: "Lua/Base", celebrationStartHour: "0", celebrationEndHour: "23" },
      "x",
    );
    expect(Object.keys(r.errors)).toEqual(["timeZone"]);
  });

  it("faixa de horas da comemoração: fim não pode ser antes do início", () => {
    const r = validateSettings(
      {
        theme: "dark", reducedMotion: false, timeZone: "America/Sao_Paulo",
        celebrationStartHour: "18", celebrationEndHour: "8",
      },
      "x",
    );
    expect(Object.keys(r.errors)).toEqual(["celebrationEndHour"]);
  });

  it("carrega configurações com padrões para campos ausentes", async () => {
    const store = createLocalDataStore(new MemoryDriver());
    expect((await loadSettings(store, "x")).timeZone).toBe("America/Sao_Paulo");
    await store.settings.save({ id: "app", theme: "light" } as never);
    const s = await loadSettings(store, "x");
    expect(s.theme).toBe("light");
    expect(s.celebrationEndHour).toBe(23);
    // Campos de versões antigas (clima, rodapé, semana do calendário) são descartados.
    await store.settings.save({ id: "app", theme: "dark", weekStartsOn: 1, footerMessage: "oi" } as never);
    expect(await loadSettings(store, "x")).not.toHaveProperty("weekStartsOn");
  });
});
