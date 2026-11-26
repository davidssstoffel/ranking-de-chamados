/**
 * Driver IndexedDB escrito à mão (sem a lib `idb`), para:
 *  - controlar 100% da sintaxe que chega ao WebView antigo;
 *  - tratar timeouts de abertura (alguns WebViews nunca disparam onsuccess
 *    em modo privado ou com o banco corrompido);
 *  - mapear QuotaExceededError para StorageError("quota").
 *
 * Esquema (versão 1): uma object store por entidade, keyPath "id".
 * Migrações futuras: incremente DB_VERSION e trate `oldVersion` em onupgradeneeded.
 */

import {
  STORE_NAMES,
  StorageError,
  type Identified,
  type StorageDriver,
  type StoreName,
} from "../types";

export const DB_NAME = "smart-wall-calendar";
/**
 * 2: lojas do ranking de chamados (rankingParticipants, rankingEntries).
 * 3: gamificação (gamificationAbsences, gamificationAudit).
 * A atualização só cria lojas novas: nada existente é apagado.
 */
export const DB_VERSION = 3;
const OPEN_TIMEOUT_MS = 5000;

function mapError(err: unknown, fallbackMsg: string): StorageError {
  if (err instanceof StorageError) return err;
  const name = (err as { name?: string } | null)?.name;
  if (name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED") {
    return new StorageError(
      "quota",
      "Espaço de armazenamento do navegador esgotado. Remova avatares grandes ou dados antigos.",
      err,
    );
  }
  if (name === "InvalidStateError" || name === "SecurityError") {
    return new StorageError("unavailable", "IndexedDB indisponível neste navegador.", err);
  }
  return new StorageError("unknown", fallbackMsg, err);
}

function promisifyRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(mapError(req.error, "Falha na operação do IndexedDB."));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(mapError(tx.error, "Falha na transação do IndexedDB."));
    tx.onabort = () => reject(mapError(tx.error, "Transação do IndexedDB abortada."));
  });
}

export function isIndexedDBAvailable(): boolean {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false; // acessar indexedDB pode lançar SecurityError
  }
}

export function openDatabase(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    const timer = setTimeout(() => {
      finish(() => reject(new StorageError("timeout", "O IndexedDB não respondeu a tempo.")));
    }, OPEN_TIMEOUT_MS);

    let req: IDBOpenDBRequest;
    try {
      req = factory.open(DB_NAME, DB_VERSION);
    } catch (err) {
      finish(() => reject(mapError(err, "Não foi possível abrir o IndexedDB.")));
      return;
    }

    req.onupgradeneeded = () => {
      const db = req.result;
      for (let i = 0; i < STORE_NAMES.length; i++) {
        const name = STORE_NAMES[i]!;
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "id" });
      }
    };
    req.onblocked = () => {
      finish(() =>
        reject(new StorageError("blocked", "Feche outras abas do painel e recarregue.")),
      );
    };
    req.onsuccess = () => {
      const db = req.result;
      if (settled) {
        db.close(); // chegou depois do timeout
        return;
      }
      // Se uma versão nova for aberta em outra aba, libera esta conexão.
      db.onversionchange = () => db.close();
      finish(() => resolve(db));
    };
    req.onerror = () => {
      finish(() => reject(mapError(req.error, "Não foi possível abrir o IndexedDB.")));
    };
  });
}

export class IndexedDBDriver implements StorageDriver {
  readonly kind = "indexeddb" as const;
  private db: IDBDatabase;

  constructor(db: IDBDatabase) {
    this.db = db;
  }

  static async open(factory?: IDBFactory): Promise<IndexedDBDriver> {
    return new IndexedDBDriver(await openDatabase(factory));
  }

  private store(name: StoreName, mode: IDBTransactionMode): { tx: IDBTransaction; os: IDBObjectStore } {
    try {
      const tx = this.db.transaction(name, mode);
      return { tx, os: tx.objectStore(name) };
    } catch (err) {
      throw mapError(err, "Não foi possível iniciar a transação.");
    }
  }

  async getAll<T extends Identified>(name: StoreName): Promise<T[]> {
    const { os } = this.store(name, "readonly");
    if (typeof os.getAll === "function") return (await promisifyRequest(os.getAll())) as T[];
    // Fallback para WebViews sem getAll (Chrome < 48): cursor.
    return new Promise<T[]>((resolve, reject) => {
      const out: T[] = [];
      const req = os.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          out.push(cursor.value as T);
          cursor.continue();
        } else resolve(out);
      };
      req.onerror = () => reject(mapError(req.error, "Falha ao ler registros."));
    });
  }

  async get<T extends Identified>(name: StoreName, id: string): Promise<T | undefined> {
    const { os } = this.store(name, "readonly");
    return (await promisifyRequest(os.get(id))) as T | undefined;
  }

  async put<T extends Identified>(name: StoreName, value: T): Promise<void> {
    const { tx, os } = this.store(name, "readwrite");
    try {
      os.put(value);
    } catch (err) {
      throw mapError(err, "Falha ao gravar registro.");
    }
    await transactionDone(tx);
  }

  async delete(name: StoreName, id: string): Promise<void> {
    const { tx, os } = this.store(name, "readwrite");
    os.delete(id);
    await transactionDone(tx);
  }

  async clear(name: StoreName): Promise<void> {
    const { tx, os } = this.store(name, "readwrite");
    os.clear();
    await transactionDone(tx);
  }

  async replaceAll(data: Partial<Record<StoreName, Identified[]>>): Promise<void> {
    const names = Object.keys(data) as StoreName[];
    if (names.length === 0) return;
    let tx: IDBTransaction;
    try {
      tx = this.db.transaction(names, "readwrite");
    } catch (err) {
      throw mapError(err, "Não foi possível iniciar a restauração.");
    }
    const done = transactionDone(tx);
    try {
      for (let i = 0; i < names.length; i++) {
        const name = names[i]!;
        const os = tx.objectStore(name);
        os.clear();
        const items = data[name] ?? [];
        for (let j = 0; j < items.length; j++) os.put(items[j]);
      }
    } catch (err) {
      try {
        tx.abort();
      } catch {
        /* já abortada */
      }
      await done.catch(() => undefined);
      throw mapError(err, "Falha ao restaurar dados.");
    }
    await done;
  }

  close(): void {
    this.db.close();
  }
}
