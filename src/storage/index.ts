/**
 * Ponto de entrada do armazenamento.
 *
 * `getStorage()` abre o IndexedDB uma única vez por página (promessa em
 * cache), detecta suporte a Blobs, pede armazenamento persistente e, se nada
 * disso funcionar, cai para memória informando o motivo em `status.warning`.
 */

import type {
  AppSettings,
  AvatarRecord,
  CelebrationState,
  CloudBaseRecord,
  Collaborator,
  Absence,
  GamificationAudit,
  GamificationSettings,
  RankingEntry,
  RankingParticipant,
  RankingSettings,
} from "@/domain/types";
import { IndexedDBDriver, isIndexedDBAvailable } from "./drivers/indexeddb-driver";
import { MemoryDriver } from "./drivers/memory-driver";
import {
  LocalRepository,
  LocalSingletonRepository,
  defaultDeps,
  type RepositoryDeps,
} from "./repositories/local-repository";
import { StorageError, type DataStore, type StorageDriver, type StorageStatus } from "./types";

export * from "./types";

export function createLocalDataStore(
  driver: StorageDriver,
  deps: RepositoryDeps = defaultDeps,
): DataStore {
  return {
    collaborators: new LocalRepository<Collaborator>(driver, "collaborators", deps),
    avatars: new LocalRepository<AvatarRecord>(driver, "avatars", deps),
    settings: new LocalSingletonRepository<AppSettings>(driver, "settings", "app"),
    celebration: new LocalSingletonRepository<CelebrationState>(driver, "meta", "celebration"),
    cloudBase: new LocalSingletonRepository<CloudBaseRecord>(driver, "meta", "cloud-base"),
    rankingParticipants: new LocalRepository<RankingParticipant>(driver, "rankingParticipants", deps),
    rankingEntries: new LocalRepository<RankingEntry>(driver, "rankingEntries", deps),
    rankingSettings: new LocalSingletonRepository<RankingSettings>(driver, "meta", "ranking-settings"),
    gamificationSettings: new LocalSingletonRepository<GamificationSettings>(driver, "meta", "gamification-settings"),
    absences: new LocalRepository<Absence>(driver, "gamificationAbsences", deps),
    gamificationAudit: new LocalRepository<GamificationAudit>(driver, "gamificationAudit", deps),
  };
}

/** Testa se o driver consegue gravar e ler um Blob (avatares). */
export async function probeBlobSupport(driver: StorageDriver): Promise<boolean> {
  if (typeof Blob === "undefined") return false;
  const id = "__blob_probe__";
  try {
    await driver.put("meta", { id, blob: new Blob(["ok"], { type: "text/plain" }) });
    const back = await driver.get<{ id: string; blob?: unknown }>("meta", id);
    await driver.delete("meta", id);
    return !!back && back.blob instanceof Blob;
  } catch {
    try {
      await driver.delete("meta", id);
    } catch {
      /* ignora */
    }
    return false;
  }
}

/**
 * Algumas WebViews deixam `persist()`/`estimate()` pendentes para sempre
 * (aguardando uma permissão que nunca aparece). Nada aqui pode travar a
 * abertura do armazenamento: limitamos o tempo de espera.
 */
function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(fallback);
      },
    );
  });
}

async function readQuota(): Promise<{ usage: number | null; quota: number | null }> {
  try {
    const s = typeof navigator !== "undefined" ? navigator.storage : undefined;
    if (s && typeof s.estimate === "function") {
      const e = await s.estimate();
      return { usage: e.usage ?? null, quota: e.quota ?? null };
    }
  } catch {
    /* indisponível */
  }
  return { usage: null, quota: null };
}

async function requestPersistence(): Promise<boolean | null> {
  try {
    const s = typeof navigator !== "undefined" ? navigator.storage : undefined;
    if (!s || typeof s.persist !== "function") return null;
    if (typeof s.persisted === "function" && (await s.persisted())) return true;
    return await s.persist();
  } catch {
    return null;
  }
}

export interface OpenedStorage {
  driver: StorageDriver;
  store: DataStore;
  status: StorageStatus;
}

export async function openStorage(): Promise<OpenedStorage> {
  let driver: StorageDriver;
  let warning: string | undefined;

  if (isIndexedDBAvailable()) {
    try {
      driver = await IndexedDBDriver.open();
    } catch (err) {
      driver = new MemoryDriver();
      warning =
        (err instanceof StorageError ? err.message : "IndexedDB falhou.") +
        " Usando memória temporária: os dados serão perdidos ao recarregar.";
    }
  } else {
    driver = new MemoryDriver();
    warning =
      "Este navegador não oferece IndexedDB. Usando memória temporária: os dados serão perdidos ao recarregar.";
  }

  const [supportsBlobs, persisted, quota] = await Promise.all([
    probeBlobSupport(driver),
    driver.kind === "indexeddb"
      ? withTimeout(requestPersistence(), 3000, null as boolean | null)
      : Promise.resolve(false),
    withTimeout(readQuota(), 3000, { usage: null as number | null, quota: null as number | null }),
    
  ]);

  return {
    driver,
    store: createLocalDataStore(driver),
    status: {
      kind: driver.kind,
      durable: driver.kind === "indexeddb",
      persisted,
      supportsBlobs,
      usageBytes: quota.usage,
      quotaBytes: quota.quota,
      warning,
    },
  };
}

let cached: Promise<OpenedStorage> | null = null;

/** Abre (uma vez) e devolve o armazenamento da página. Só no navegador. */
export function getStorage(): Promise<OpenedStorage> {
  if (typeof window === "undefined") {
    return Promise.reject(new StorageError("unavailable", "Armazenamento só existe no navegador."));
  }
  if (!cached) {
    cached = openStorage().catch((err) => {
      cached = null; // permite nova tentativa
      throw err;
    });
  }
  return cached;
}
