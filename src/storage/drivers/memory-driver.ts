/**
 * Driver em memória.
 * Usado (1) nos testes e (2) como fallback quando o IndexedDB está
 * indisponível — o painel continua funcionando, mas um aviso claro é
 * exibido, pois os dados se perdem ao recarregar.
 */

import { STORE_NAMES, type Identified, type StorageDriver, type StoreName } from "../types";

function copy<T>(value: T): T {
  // Cópia rasa: protege contra mutação acidental sem quebrar Blobs.
  return value && typeof value === "object" ? ({ ...(value as object) } as T) : value;
}

export class MemoryDriver implements StorageDriver {
  readonly kind = "memory" as const;
  private data: Record<StoreName, Map<string, Identified>>;

  constructor() {
    const d = {} as Record<StoreName, Map<string, Identified>>;
    for (let i = 0; i < STORE_NAMES.length; i++) d[STORE_NAMES[i]!] = new Map();
    this.data = d;
  }

  async getAll<T extends Identified>(store: StoreName): Promise<T[]> {
    const out: T[] = [];
    this.data[store].forEach((v) => out.push(copy(v) as T));
    return out;
  }

  async get<T extends Identified>(store: StoreName, id: string): Promise<T | undefined> {
    const v = this.data[store].get(id);
    return v ? (copy(v) as T) : undefined;
  }

  async put<T extends Identified>(store: StoreName, value: T): Promise<void> {
    this.data[store].set(value.id, copy(value));
  }

  async delete(store: StoreName, id: string): Promise<void> {
    this.data[store].delete(id);
  }

  async clear(store: StoreName): Promise<void> {
    this.data[store].clear();
  }

  async replaceAll(data: Partial<Record<StoreName, Identified[]>>): Promise<void> {
    const names = Object.keys(data) as StoreName[];
    for (let i = 0; i < names.length; i++) {
      const name = names[i]!;
      const map = new Map<string, Identified>();
      const items = data[name] ?? [];
      for (let j = 0; j < items.length; j++) map.set(items[j]!.id, copy(items[j]!));
      this.data[name] = map;
    }
  }

  close(): void {
    /* nada a liberar */
  }
}
