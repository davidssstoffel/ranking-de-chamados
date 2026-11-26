import { describe, expect, it } from "vitest";
import { createLocalDataStore } from "@/storage";
import { MemoryDriver } from "@/storage/drivers/memory-driver";
import type { DataStore } from "@/storage/types";
import { syncOnce, type CloudApi } from "@/cloud/sync";
import { parseCloudState, type CloudState } from "@/cloud/state";

/** Servidor falso com a mesma semântica das rotas /api/nuvem (ETag + gravação condicional). */
function fakeServer() {
  let state: string | null = null;
  let version = 0;
  let clock = 1000;
  const parts = new Map<string, Blob>();
  const etag = () => (state ? '"v' + version + '"' : null);
  let staleNext: { etag: string; text: string } | null = null;
  const api: CloudApi = {
    async getState(ifNoneMatch) {
      if (staleNext) {
        const s = staleNext;
        staleNext = null;
        return { status: 200, etag: s.etag, state: parseCloudState(s.text) };
      }
      if (!state) return { status: 404 };
      if (ifNoneMatch === etag()) return { status: 304 };
      return { status: 200, etag: etag()!, state: parseCloudState(state) };
    },
    async putState(ifMatch, s) {
      if ((ifMatch || null) !== etag()) return { ok: false, etag: etag(), state: state ? parseCloudState(state) : null };
      const savedAt = new Date(clock++ * 1000).toISOString();
      state = JSON.stringify({ ...s, savedAt });
      version++;
      return { ok: true, etag: etag()!, savedAt };
    },
    async getAvatarPart(id, p) {
      return parts.get(id + "/" + p) || null;
    },
    async putAvatarPart(id, p, d) {
      parts.set(id + "/" + p, d);
    },
    async deleteAvatar(id, n) {
      for (let i = 0; i < n; i++) parts.delete(id + "/" + i);
    },
  };
  return {
    api,
    parts,
    current: (): CloudState | null => (state ? parseCloudState(state) : null),
    serveStaleOnce(text: string, tag: string) {
      staleNext = { etag: tag, text };
    },
    snapshot: () => ({ text: state!, etag: etag()! }),
  };
}

const device = () => createLocalDataStore(new MemoryDriver());
const titles = async (d: DataStore) => (await d.collaborators.list()).map((t) => t.displayName).sort();
const task = (title: string) => ({ fullName: title, displayName: title, birthdayDay: 1, birthdayMonth: 1, department: "TI", active: true });

describe("sincronização entre aparelhos", () => {
  it("tablet envia os dados que já tinha; computador recebe; edições se somam", async () => {
    const srv = fakeServer();
    const tablet = device();
    const pc = device();
    await tablet.collaborators.create(task("Do tablet"));
    await pc.collaborators.create(task("Do computador"));

    // 1) Tablet entra como admin e sobe o que tem
    expect((await syncOnce(tablet, srv.api, { role: "admin" })).pushed).toBe(true);
    // 2) Computador junta (primeira conexão: nada se perde)
    await syncOnce(pc, srv.api, { role: "admin" });
    expect(await titles(pc)).toEqual(["Do computador", "Do tablet"]);
    // 3) Tablet vira exibição e recebe
    await syncOnce(tablet, srv.api, { role: "exibicao" });
    expect(await titles(tablet)).toEqual(["Do computador", "Do tablet"]);

    // 4) Computador apaga e cria; tablet recebe
    const doTablet = (await pc.collaborators.list()).find((t) => t.displayName === "Do tablet")!;
    await pc.collaborators.remove(doTablet.id);
    await pc.collaborators.create(task("Nova"));
    await syncOnce(pc, srv.api, { role: "admin" });
    await syncOnce(tablet, srv.api, { role: "exibicao" });
    expect(await titles(tablet)).toEqual(["Do computador", "Nova"]);

    // 5) Nada mudou: não grava de novo
    const r = await syncOnce(pc, srv.api, { role: "admin" });
    expect(r).toMatchObject({ pushed: false, applied: false });
  });

  it("dois computadores editando ao mesmo tempo: conflito resolvido sem perder nada", async () => {
    const srv = fakeServer();
    const a = device();
    const b = device();
    await a.collaborators.create(task("Inicial"));
    await syncOnce(a, srv.api, { role: "admin" });
    await syncOnce(b, srv.api, { role: "admin" });

    await a.collaborators.create(task("Feita no A"));
    await b.collaborators.create(task("Feita no B"));
    await syncOnce(a, srv.api, { role: "admin" });
    await syncOnce(b, srv.api, { role: "admin" }); // recebe 409 internamente e junta
    await syncOnce(a, srv.api, { role: "admin" });
    expect(await titles(a)).toEqual(["Feita no A", "Feita no B", "Inicial"]);
    expect(await titles(b)).toEqual(["Feita no A", "Feita no B", "Inicial"]);
  });

  it("imagens sobem em partes e descem no outro aparelho; apagar remove da nuvem", async () => {
    const srv = fakeServer();
    const pc = device();
    const tablet = device();
    const big = new Uint8Array(7 * 1024 * 1024).map((_v, i) => i % 251);
    await pc.avatars.create({ id: "av-1", collaboratorId: "c1", kind: "avatar", mimeType: "image/webp", width: 1, height: 1, sizeBytes: big.byteLength, blob: new Blob([big], { type: "image/webp" }) });
    await syncOnce(pc, srv.api, { role: "admin" });
    expect(srv.parts.size).toBe(3);
    await syncOnce(tablet, srv.api, { role: "exibicao" });
    const got = await tablet.avatars.get("av-1");
    expect(got!.blob.size).toBe(big.byteLength);
    expect(new Uint8Array(await got!.blob.arrayBuffer())[300]).toBe(300 % 251);

    await pc.avatars.remove("av-1");
    await syncOnce(pc, srv.api, { role: "admin" });
    expect(srv.parts.size).toBe(0);
    await syncOnce(tablet, srv.api, { role: "exibicao" });
    expect(await tablet.avatars.list()).toHaveLength(0);
  });

  it("tablet de exibição com nuvem vazia mantém seus dados", async () => {
    const srv = fakeServer();
    const tablet = device();
    await tablet.collaborators.create(task("Local"));
    expect((await syncOnce(tablet, srv.api, { role: "exibicao" })).cloudEmpty).toBe(true);
    expect(await titles(tablet)).toEqual(["Local"]);
    expect(srv.current()).toBeNull();
  });

  it("'usar só os da nuvem' descarta o que é só deste aparelho", async () => {
    const srv = fakeServer();
    const a = device();
    await a.collaborators.create(task("Na nuvem"));
    await syncOnce(a, srv.api, { role: "admin" });
    const b = device();
    await b.collaborators.create(task("Rascunho local"));
    await syncOnce(b, srv.api, { role: "admin", mode: "nuvem" });
    expect(await titles(b)).toEqual(["Na nuvem"]);
    expect(srv.current()!.collaborators.map((t) => t.displayName)).toEqual(["Na nuvem"]);
  });

  it("versão velha vinda do cache é ignorada (não desfaz alterações)", async () => {
    const srv = fakeServer();
    const pc = device();
    await pc.collaborators.create(task("Primeira"));
    await syncOnce(pc, srv.api, { role: "admin" });
    const old = srv.snapshot();
    await pc.collaborators.create(task("Segunda"));
    await syncOnce(pc, srv.api, { role: "admin" });
    srv.serveStaleOnce(old.text, old.etag);
    await syncOnce(pc, srv.api, { role: "admin" });
    expect(await titles(pc)).toEqual(["Primeira", "Segunda"]);
    expect(srv.current()!.collaborators).toHaveLength(2);
  });

  it("imagem que falhou no download é tentada de novo e não é apagada da nuvem", async () => {
    const srv = fakeServer();
    const pc = device();
    await pc.avatars.create({ id: "av-2", collaboratorId: "c", kind: "avatar", mimeType: "image/png", width: 1, height: 1, sizeBytes: 3, blob: new Blob(["abc"]) });
    await syncOnce(pc, srv.api, { role: "admin" });
    const saved = srv.parts.get("av-2/0")!;
    srv.parts.delete("av-2/0");
    const other = device();
    expect((await syncOnce(other, srv.api, { role: "admin" })).missingImages).toBe(1);
    expect(srv.current()!.avatars).toHaveLength(1); // não "apagou" lá
    srv.parts.set("av-2/0", saved);
    await syncOnce(other, srv.api, { role: "admin" });
    expect(await other.avatars.get("av-2")).toBeTruthy();
  });

  it("ranking: +1 lançados em dois computadores ao mesmo tempo somam (nenhum se perde)", async () => {
    const srv = fakeServer();
    const a = device();
    const b = device();
    const tablet = device();
    await a.rankingParticipants.create({ id: "p1", name: "Ana", color: "#38bdf8", active: true, sortOrder: 1 } as never);
    await syncOnce(a, srv.api, { role: "admin" });
    await syncOnce(b, srv.api, { role: "admin" });
    for (let i = 0; i < 3; i++) await a.rankingEntries.create({ participantId: "p1", weekKey: "2026-11-21", delta: 1 });
    for (let i = 0; i < 2; i++) await b.rankingEntries.create({ participantId: "p1", weekKey: "2026-11-21", delta: 1 });
    await syncOnce(a, srv.api, { role: "admin" });
    await syncOnce(b, srv.api, { role: "admin" });
    await syncOnce(tablet, srv.api, { role: "exibicao" });
    const sum = (await tablet.rankingEntries.list()).reduce((t, e) => t + e.delta, 0);
    expect(sum).toBe(5);
    expect((await tablet.rankingParticipants.list()).map((p) => p.name)).toEqual(["Ana"]);
  });
});
