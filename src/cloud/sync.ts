/**
 * Uma rodada de sincronização com a nuvem:
 *  1. baixa o pacote (ou recebe "não mudou" pelo ETag);
 *  2. junta com o que está neste aparelho (3 vias, ver state.ts);
 *  3. se for administração e algo mudou aqui: envia imagens novas e o pacote
 *     (gravação condicional; se outro aparelho gravou antes, junta de novo);
 *  4. grava o resultado no aparelho e guarda a "base" para a próxima vez.
 *
 * Aparelho de exibição (tablet com TABLET_CHAVE) só recebe: nunca envia e,
 * se a nuvem estiver vazia, mantém os dados locais intactos.
 */

import type { DataStore } from "@/storage/types";
import { applyToLocal, AVATAR_PART_BYTES, exportLocal, localAvatarBlob } from "./local";
import {
  countRecords,
  emptyCloudState,
  mergeStates,
  parseCloudState,
  stateSignature,
  type CloudAvatar,
  type CloudState,
} from "./state";

export type CloudRole = "admin" | "exibicao";

export type GetStateResult =
  | { status: 304 }
  | { status: 404 }
  | { status: 200; etag: string; state: CloudState };

export type PutStateResult =
  | { ok: true; etag: string; savedAt: string }
  | { ok: false; etag: string | null; state: CloudState | null };

export interface CloudApi {
  getState(ifNoneMatch?: string, fresh?: boolean): Promise<GetStateResult>;
  putState(ifMatch: string | null, state: CloudState): Promise<PutStateResult>;
  getAvatarPart(id: string, part: number): Promise<Blob | null>;
  putAvatarPart(id: string, part: number, data: Blob): Promise<void>;
  deleteAvatar(id: string, parts: number): Promise<void>;
}

export interface SyncOptions {
  role: CloudRole;
  /** Primeira conexão: "juntar" (padrão) ou "nuvem" = descarta o que é só deste aparelho. */
  mode?: "juntar" | "nuvem";
  /** Ler sem o cache do Blob (o aviso em tempo real disse que mudou). */
  fresh?: boolean;
  now?: () => number;
}

export interface SyncResult {
  pushed: boolean;
  applied: boolean;
  downloaded: number;
  missingImages: number;
  cloudEmpty: boolean;
  records: number;
  /** ETag da versão que este aparelho tem agora. */
  etag: string | null;
}

const MAX_CONFLICT_RETRIES = 4;

function readBase(raw: unknown): CloudState | null {
  if (!raw) return null;
  try {
    return parseCloudState(JSON.stringify(raw));
  } catch {
    return null;
  }
}

async function downloadAvatar(api: CloudApi, a: CloudAvatar): Promise<Blob | null> {
  const parts: Blob[] = [];
  for (let i = 0; i < a.parts; i++) {
    const p = await api.getAvatarPart(a.id, i).catch(() => null);
    if (!p) return null;
    parts.push(p);
  }
  return new Blob(parts, { type: a.mimeType });
}

async function uploadAvatar(api: CloudApi, a: CloudAvatar, blob: Blob): Promise<void> {
  for (let i = 0; i < a.parts; i++) {
    await api.putAvatarPart(a.id, i, blob.slice(i * AVATAR_PART_BYTES, (i + 1) * AVATAR_PART_BYTES));
  }
}

export async function syncOnce(store: DataStore, api: CloudApi, opts: SyncOptions): Promise<SyncResult> {
  const now = opts.now || Date.now;
  const iso = () => new Date(now()).toISOString();
  const baseRec = await store.cloudBase.get();
  let base = readBase(baseRec?.state);
  let baseEtag = base ? baseRec!.etag : null;

  // 1) Pacote da nuvem
  let remote: CloudState | null;
  let etag: string | null;
  const got = await api.getState(opts.fresh ? undefined : baseEtag || undefined, opts.fresh);
  if (got.status === 304) {
    remote = base;
    etag = baseEtag;
  } else if (got.status === 404) {
    remote = null;
    etag = null;
  } else {
    remote = got.state;
    etag = got.etag;
    // O cache da Vercel pode devolver por até ~60 s uma versão anterior à
    // que este aparelho já tem: ignora a versão velha.
    if (!opts.fresh && base && baseEtag && remote.savedAt && base.savedAt && remote.savedAt < base.savedAt) {
      remote = base;
      etag = baseEtag;
    }
  }

  const local = await exportLocal(store, iso());
  const result: SyncResult = { pushed: false, applied: false, downloaded: 0, missingImages: 0, cloudEmpty: !remote, records: 0, etag: null };

  let merged: CloudState;
  if (opts.role !== "admin") {
    // Só exibição: a nuvem manda. Nuvem vazia → não mexe em nada.
    if (!remote) {
      result.records = countRecords(local);
      return result;
    }
    merged = remote;
  } else {
    if (opts.mode === "nuvem") base = local;
    let attempt = 0;
    for (;;) {
      merged = mergeStates(base, local, remote || emptyCloudState(iso()), iso());
      const changed = remote ? stateSignature(merged) !== stateSignature(remote) : countRecords(merged) + merged.avatars.length > 0 || !!merged.settings;
      if (!changed) break;

      // Imagens que a nuvem ainda não tem (imutáveis: sobem uma vez).
      const inRemote = new Set((remote?.avatars || []).map((a) => a.id));
      for (const a of merged.avatars) {
        if (inRemote.has(a.id)) continue;
        const blob = await localAvatarBlob(store, a.id);
        if (blob) await uploadAvatar(api, a, blob);
      }

      const put = await api.putState(etag, merged);
      if (put.ok) {
        const removed = (remote?.avatars || []).filter((a) => !merged.avatars.some((m) => m.id === a.id));
        for (const a of removed) await api.deleteAvatar(a.id, a.parts).catch(() => undefined);
        merged = { ...merged, savedAt: put.savedAt };
        etag = put.etag;
        result.pushed = true;
        break;
      }
      // Outro aparelho gravou antes: junta com a versão dele e tenta de novo.
      if (++attempt >= MAX_CONFLICT_RETRIES) throw new Error("A nuvem mudou várias vezes seguidas. Tente de novo em instantes.");
      remote = put.state;
      etag = put.etag;
    }
  }

  // 2) Aplica no aparelho (só se algo for diferente do que já está aqui).
  if (stateSignature(merged) !== stateSignature(local)) {
    const r = await applyToLocal(store, merged, (a) => downloadAvatar(api, a), iso());
    result.applied = true;
    result.downloaded = r.downloaded;
    result.missingImages = r.missing;
  }

  // 3) Base para a próxima junção. Imagens que não baixaram ficam fora da base,
  //    para serem tentadas de novo (e não parecerem "apagadas aqui").
  let nextBase = merged;
  let nextEtag = etag;
  if (result.missingImages) {
    const have = new Set((await store.avatars.list()).map((a) => a.id));
    nextBase = { ...merged, avatars: merged.avatars.filter((a) => have.has(a.id)) };
    nextEtag = null; // força baixar o pacote inteiro na próxima rodada
  }
  await store.cloudBase.save({ id: "cloud-base", etag: nextEtag, state: nextBase, syncedAt: iso() });
  result.cloudEmpty = false;
  result.records = countRecords(merged);
  result.etag = etag;
  return result;
}

/** Esquece a base (ao desconectar): a próxima conexão começa do zero. */
export async function forgetCloudBase(store: DataStore): Promise<void> {
  await store.cloudBase.clear();
}

// ---------------------------------------------------------------------------
// API HTTP (rotas /api/nuvem do próprio site)
// ---------------------------------------------------------------------------

export class CloudAuthError extends Error {
  constructor(message = "Este aparelho não está conectado à nuvem.") {
    super(message);
    this.name = "CloudAuthError";
  }
}

async function errorText(r: Response): Promise<string> {
  try {
    const j = (await r.json()) as { error?: string };
    if (j && j.error) return j.error;
  } catch {
    /* sem corpo */
  }
  return "Erro " + r.status + " na nuvem.";
}

async function check(r: Response): Promise<Response> {
  if (r.status === 401 || r.status === 403) throw new CloudAuthError(await errorText(r));
  if (!r.ok) throw new Error(await errorText(r));
  return r;
}

/** `credentials: "same-origin"` é obrigatório: no Chrome 66 o padrão do fetch não envia cookies. */
const CRED: RequestInit = { credentials: "same-origin", cache: "no-store" };

export const httpCloudApi: CloudApi = {
  async getState(ifNoneMatch, fresh) {
    const headers: Record<string, string> = {};
    if (ifNoneMatch) headers["If-None-Match"] = ifNoneMatch;
    const r = await fetch("/api/nuvem/estado/" + (fresh ? "?fresh=1" : ""), { ...CRED, headers });
    if (r.status === 304) return { status: 304 };
    if (r.status === 404) return { status: 404 };
    await check(r);
    const text = await r.text();
    return { status: 200, etag: r.headers.get("ETag") || "", state: parseCloudState(text) };
  },
  async putState(ifMatch, state) {
    const r = await fetch("/api/nuvem/estado/", {
      ...CRED,
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ifMatch, state }),
    });
    if (r.status === 409) {
      const j = (await r.json()) as { etag: string | null; state: unknown };
      return { ok: false, etag: j.etag, state: j.state ? parseCloudState(JSON.stringify(j.state)) : null };
    }
    await check(r);
    const j = (await r.json()) as { etag: string; savedAt: string };
    return { ok: true, etag: j.etag, savedAt: j.savedAt };
  },
  async getAvatarPart(id, part) {
    const r = await fetch("/api/nuvem/avatar/?id=" + encodeURIComponent(id) + "&parte=" + part, { credentials: "same-origin" });
    if (r.status === 404) return null;
    await check(r);
    return r.blob();
  },
  async putAvatarPart(id, part, data) {
    await check(
      await fetch("/api/nuvem/avatar/?id=" + encodeURIComponent(id) + "&parte=" + part, {
        ...CRED,
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: data,
      }),
    );
  },
  async deleteAvatar(id, parts) {
    await check(
      await fetch("/api/nuvem/avatar/?id=" + encodeURIComponent(id) + "&partes=" + parts, { ...CRED, method: "DELETE" }),
    );
  },
};
