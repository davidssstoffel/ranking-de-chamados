import { describe, expect, it } from "vitest";
import { emptyCloudState, mergeRecords, mergeStates, parseCloudState, stateSignature } from "@/cloud/state";
import { applyToLocal, exportLocal } from "@/cloud/local";
import { MemoryDriver } from "@/storage/drivers/memory-driver";
import { createLocalDataStore } from "@/storage";

interface Task { id: string; title: string; createdAt: string; updatedAt: string }
const t = (id: string, updatedAt: string, title = id): Task => ({ id, title, createdAt: "2026-01-01", updatedAt });
const sig = (x: Task) => x.updatedAt;
const newer = (l: Task, r: Task) => (r.updatedAt > l.updatedAt ? r : l);
const ids = (l: Task[]) => l.map((x) => x.id + "@" + x.updatedAt).sort();

describe("junção de 3 vias", () => {
  const base = [t("a", "1"), t("b", "1"), t("c", "1"), t("d", "1")];

  it("alterações de lados diferentes se somam", () => {
    const local = [t("a", "2"), t("b", "1"), t("c", "1"), t("d", "1"), t("novo-aqui", "2")];
    const remote = [t("a", "1"), t("b", "3"), t("c", "1"), t("novo-la", "3")]; // d apagado lá
    expect(ids(mergeRecords(base, local, remote, sig, newer))).toEqual(["a@2", "b@3", "c@1", "novo-aqui@2", "novo-la@3"]);
  });

  it("apagado aqui some; apagado lá some", () => {
    const local = [t("b", "1"), t("c", "1"), t("d", "1")]; // a apagado aqui
    const remote = [t("a", "1"), t("b", "1"), t("c", "1")]; // d apagado lá
    expect(ids(mergeRecords(base, local, remote, sig, newer))).toEqual(["b@1", "c@1"]);
  });

  it("os dois editaram: vence o mais recente", () => {
    const local = base.map((x) => (x.id === "a" ? t("a", "5") : x));
    const remote = base.map((x) => (x.id === "a" ? t("a", "4") : x));
    expect(mergeRecords(base, local, remote, sig, newer).find((x) => x.id === "a")!.updatedAt).toBe("5");
  });

  it("apagado de um lado e editado do outro: a edição vence", () => {
    const local = base.filter((x) => x.id !== "a");
    const remote = base.map((x) => (x.id === "a" ? t("a", "9") : x));
    expect(mergeRecords(base, local, remote, sig, newer).some((x) => x.id === "a")).toBe(true);
  });

  it("primeira conexão (sem base): junta tudo, nada se perde", () => {
    expect(ids(mergeRecords(undefined, [t("x", "1")], [t("y", "1")], sig, newer))).toEqual(["x@1", "y@1"]);
  });

  it("'usar só os da nuvem': base = local descarta o que é só daqui", () => {
    const local = [t("x", "1")];
    expect(ids(mergeRecords(local, local, [t("y", "1")], sig, newer))).toEqual(["y@1"]);
  });

  it("estados completos: configurações mais novas vencem", () => {
    const b = emptyCloudState("x");
    const s = (u: string, theme: "dark" | "light") => ({ id: "app", theme, updatedAt: u }) as never;
    const m = mergeStates({ ...b, settings: s("1", "dark") }, { ...b, settings: s("3", "light") }, { ...b, settings: s("2", "dark") }, "agora");
    expect(m.settings).toMatchObject({ theme: "light" });
    expect(stateSignature(m)).toBe(stateSignature({ ...m, savedAt: "outro" }));
  });

  it("recusa conteúdo que não é do sistema", () => {
    expect(() => parseCloudState("{}")).toThrow(/não são deste sistema/);
    expect(() => parseCloudState("nada")).toThrow(/corrompidos/);
    expect(() => parseCloudState(JSON.stringify({ ...emptyCloudState("x"), version: 99 }))).toThrow(/mais nova/);
  });
});

describe("exportar e aplicar no aparelho", () => {
  it("ida e volta: colaboradores, imagens e ranking", async () => {
    const a = createLocalDataStore(new MemoryDriver());
    await a.collaborators.create({ id: "c1", fullName: "Ana Lima", displayName: "Ana", birthdayDay: 1, birthdayMonth: 2, department: "TI", active: true, avatarId: "av1" });
    await a.avatars.create({ id: "av1", collaboratorId: "c1", kind: "avatar", mimeType: "image/png", width: 1, height: 1, sizeBytes: 3, blob: new Blob(["abc"]) });
    await a.rankingParticipants.create({ name: "Ana", color: "#38bdf8", active: true, sortOrder: 0 } as never);

    const exported = await exportLocal(a, "agora");
    expect(exported.avatars[0]).toMatchObject({ id: "av1", parts: 1 });
    expect(exported.avatars[0]).not.toHaveProperty("blob");
    expect(exported).not.toHaveProperty("appointments");
    expect(exported).not.toHaveProperty("calendarSources");
    expect(JSON.parse(JSON.stringify(exported))).toEqual(exported); // serializável

    const b = createLocalDataStore(new MemoryDriver());
    const r = await applyToLocal(b, exported, async () => new Blob(["abc"]), "agora");
    expect(r).toEqual({ downloaded: 1, missing: 0 });
    expect((await b.avatars.get("av1"))!.blob.size).toBe(3);
    expect(await b.collaborators.list()).toHaveLength(1);
    expect((await b.rankingParticipants.list()).map((p) => p.name)).toEqual(["Ana"]);
  });

  it("pacote antigo com compromissos e Outlook é lido sem erro (esses campos são ignorados)", () => {
    const old = { ...emptyCloudState("x"), appointments: [{ id: "a1" }], calendarSources: [{ id: "L" }] };
    const parsed = parseCloudState(JSON.stringify(old));
    expect(parsed).not.toHaveProperty("appointments");
    expect(parsed).not.toHaveProperty("calendarSources");
  });

  it("imagem que falhou no download não apaga o colaborador", async () => {
    const b = createLocalDataStore(new MemoryDriver());
    const s = { ...emptyCloudState("x"), avatars: [{ id: "av", collaboratorId: "c", kind: "avatar" as const, mimeType: "image/png" as const, width: 1, height: 1, sizeBytes: 1, parts: 1, createdAt: "", updatedAt: "" }] };
    expect(await applyToLocal(b, s, async () => null, "x")).toEqual({ downloaded: 0, missing: 1 });
  });
});
