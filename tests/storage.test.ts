import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { IndexedDBDriver } from "@/storage/drivers/indexeddb-driver";
import { MemoryDriver } from "@/storage/drivers/memory-driver";
import { createLocalDataStore, probeBlobSupport, StorageError, type StorageDriver } from "@/storage";
import type { Collaborator } from "@/domain/types";

function deps() {
  let t = Date.UTC(2026, 10, 23, 12, 0);
  let n = 0;
  return { clock: () => (t += 1000), idFactory: () => "id-" + ++n };
}

const newTask = (title: string): Omit<Collaborator, "id" | "createdAt" | "updatedAt"> => ({
  fullName: title,
  displayName: title,
  birthdayDay: 1,
  birthdayMonth: 1,
  department: "TI",
  active: true,
});

async function contract(makeDriver: () => Promise<StorageDriver>) {
  const driver = await makeDriver();
  const store = createLocalDataStore(driver, deps());

  const a = await store.collaborators.create(newTask("Comprar café"));
  expect(a.id).toBe("id-1");
  expect(a.createdAt).toBe(a.updatedAt);

  const b = await store.collaborators.update(a.id, { active: false });
  expect(b.active).toBe(false);
  expect(b.createdAt).toBe(a.createdAt);
  expect(b.updatedAt > a.updatedAt).toBe(true);

  await store.collaborators.create(newTask("Ligar para fornecedor"));
  expect(await store.collaborators.list()).toHaveLength(2);

  await store.collaborators.remove(a.id);
  expect(await store.collaborators.get(a.id)).toBeUndefined();

  await expect(store.collaborators.update("nao-existe", { active: false })).rejects.toMatchObject({
    code: "not-found",
  });

  // Singleton
  await store.celebration.save({ id: "celebration", dismissedWindowKey: "2026-11-23T09", updatedAt: "x" });
  expect((await store.celebration.get())?.dismissedWindowKey).toBe("2026-11-23T09");

  // Restauração atômica
  await driver.replaceAll({ collaborators: [{ id: "r1" }, { id: "r2" }, { id: "r3" }] });
  expect((await store.collaborators.list()).map((t) => t.id).sort()).toEqual(["r1", "r2", "r3"]);

  driver.close();
}

describe("camada de armazenamento", () => {
  it("MemoryDriver cumpre o contrato", async () => {
    await contract(async () => new MemoryDriver());
  });

  it("IndexedDBDriver cumpre o contrato", async () => {
    await contract(() => IndexedDBDriver.open(new IDBFactory()));
  });

  it("os dados persistem entre aberturas do IndexedDB", async () => {
    const factory = new IDBFactory();
    const d1 = await IndexedDBDriver.open(factory);
    await createLocalDataStore(d1, deps()).collaborators.create(newTask("Persistente"));
    d1.close();
    const d2 = await IndexedDBDriver.open(factory);
    const list = await createLocalDataStore(d2, deps()).collaborators.list();
    expect(list.map((t) => t.displayName)).toEqual(["Persistente"]);
    d2.close();
  });

  it("falha de abertura do IndexedDB vira StorageError", async () => {
    const broken = {
      open() {
        throw Object.assign(new Error("negado"), { name: "SecurityError" });
      },
    } as unknown as IDBFactory;
    await expect(IndexedDBDriver.open(broken)).rejects.toBeInstanceOf(StorageError);
    await expect(IndexedDBDriver.open(broken)).rejects.toMatchObject({ code: "unavailable" });
  });

  it("memória aceita Blob (avatares)", async () => {
    expect(await probeBlobSupport(new MemoryDriver())).toBe(true);
  });
});
