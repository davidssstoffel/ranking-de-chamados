"use client";

import { useCallback, useEffect, useState } from "react";
import type { AppSettings } from "@/domain/types";
import { getStorage, StorageError, type CreateInput, type DataStore, type Repository, type StorageStatus, type UpdateInput } from "@/storage";
import { notifyDataChanged, onDataChanged } from "@/storage/events";
import { loadSettings } from "@/storage/settings";

type RepoKey = "collaborators";
type EntityOf<K extends RepoKey> = DataStore[K] extends Repository<infer T> ? T : never;

export function errorMessage(e: unknown): string {
  if (e instanceof StorageError) return e.message;
  if (e instanceof Error) return e.message;
  return String(e);
}

/**
 * Lista + operações de um cadastro (colaboradores).
 * Toda gravação avisa o painel (`notifyDataChanged`) e recarrega a lista.
 * Erros de armazenamento (cota, IndexedDB indisponível) são propagados com
 * mensagens em português para a tela mostrar.
 */
export function useCollection<K extends RepoKey>(key: K) {
  type T = EntityOf<K>;
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<StorageStatus | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);

  const repo = useCallback(async () => {
    const s = await getStorage();
    return { repo: s.store[key] as unknown as Repository<T>, opened: s };
  }, [key]);

  const reload = useCallback(async () => {
    try {
      const { repo: r, opened } = await repo();
      const [list, st] = await Promise.all([r.list(), loadSettings(opened.store, new Date().toISOString())]);
      setItems(list);
      setSettings(st);
      setStatus(opened.status);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [repo]);

  useEffect(() => {
    reload();
    return onDataChanged(reload);
  }, [reload]);

  const create = useCallback(
    async (input: CreateInput<T>) => {
      const { repo: r } = await repo();
      const created = await r.create(input);
      notifyDataChanged();
      return created;
    },
    [repo],
  );

  const update = useCallback(
    async (id: string, patch: UpdateInput<T>) => {
      const { repo: r } = await repo();
      const updated = await r.update(id, patch);
      notifyDataChanged();
      return updated;
    },
    [repo],
  );

  const remove = useCallback(
    async (id: string) => {
      const { repo: r } = await repo();
      await r.remove(id);
      notifyDataChanged();
    },
    [repo],
  );

  return { items, loading, error, status, settings, reload, create, update, remove };
}

/** Configurações do aparelho, com gravação e aviso ao painel. */
export function useSettings() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const s = await getStorage();
      setSettings(await loadSettings(s.store, new Date().toISOString()));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const save = useCallback(async (value: AppSettings) => {
    const s = await getStorage();
    const saved = await s.store.settings.save(value);
    setSettings(saved);
    notifyDataChanged();
    return saved;
  }, []);

  return { settings, error, save, reload };
}
