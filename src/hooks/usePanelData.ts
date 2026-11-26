"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AppSettings, Collaborator } from "@/domain/types";
import { MemoryDriver } from "@/storage/drivers/memory-driver";
import { createLocalDataStore, getStorage, type DataStore } from "@/storage";
import { onDataChanged } from "@/storage/events";
import { applyAppearance, loadSettings } from "@/storage/settings";
import { seedDemoData } from "@/demo/sample-data";
import { now as clockNow } from "@/lib/time/clock";

export interface PanelData {
  collaborators: Collaborator[];
  settings: AppSettings;
  /** Momento em que os dados foram carregados (rodapé "Atualizado às"). */
  loadedAt: number;
  source: "demo" | "local";
  /** Aviso do armazenamento (ex.: caiu para memória temporária). */
  storageWarning?: string;
  /** Janela de comemoração fechada manualmente (única coisa persistida do ciclo). */
  dismissedCelebrationKey?: string;
}

/** Recarga de segurança, caso algum aviso de mudança se perca. */
const PERIODIC_RELOAD_MS = 10 * 60 * 1000;

/** `?demo=1` na URL usa dados fictícios em memória — nunca grava no IndexedDB. */
export function isDemoRequested(): boolean {
  try {
    return /(?:^|[?&])demo=1(?:&|$)/.test(window.location.search);
  } catch {
    return false;
  }
}

async function readAll(store: DataStore, source: PanelData["source"], warning?: string): Promise<PanelData> {
  const loadedAt = clockNow();
  const [collaborators, settings, celebration] = await Promise.all([
    store.collaborators.list(),
    loadSettings(store, new Date(loadedAt).toISOString()),
    store.celebration.get(),
  ]);
  return {
    collaborators,
    settings,
    loadedAt,
    source,
    storageWarning: warning,
    dismissedCelebrationKey: celebration?.dismissedWindowKey,
  };
}

/**
 * Dados do painel, lidos pela camada de repositórios (IndexedDB).
 *
 * Recarrega quando:
 *  - algo é salvo no /admin (mesma aba ou outra);
 *  - o painel volta do segundo plano / o tablet acorda;
 *  - a cada 10 min, como garantia.
 * Em caso de falha na recarga, mantém os últimos dados exibidos.
 */
export function usePanelData(): {
  data: PanelData | null;
  error: string | null;
  dismissCelebration: (windowKey: string) => void;
} {
  const [data, setData] = useState<PanelData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const demoStore = useRef<DataStore | null>(null);
  const activeStore = useRef<DataStore | null>(null);
  const loading = useRef(false);

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      let next: PanelData;
      if (isDemoRequested()) {
        if (!demoStore.current) {
          const store = createLocalDataStore(new MemoryDriver());
          await seedDemoData(store, clockNow(), "America/Sao_Paulo");
          demoStore.current = store;
        }
        activeStore.current = demoStore.current;
        next = await readAll(demoStore.current, "demo");
      } else {
        const opened = await getStorage();
        activeStore.current = opened.store;
        next = await readAll(opened.store, "local", opened.status.warning);
      }
      applyAppearance(next.settings);
      setData(next);
      setError(null);
    } catch (e: unknown) {
      // Mantém os dados anteriores na tela; só mostra erro se nunca carregou.
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      loading.current = false;
    }
  }, []);

  useEffect(() => {
    load();
    const offData = onDataChanged(load);
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", load);
    const timer = setInterval(load, PERIODIC_RELOAD_MS);
    return () => {
      offData();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", load);
      clearInterval(timer);
    };
  }, [load]);

  /** Fecha a comemoração da janela atual e grava só a chave da janela. */
  const dismissCelebration = useCallback((windowKey: string) => {
    setData((d) => (d ? { ...d, dismissedCelebrationKey: windowKey } : d));
    const store = activeStore.current;
    if (store) {
      store.celebration
        .save({ id: "celebration", dismissedWindowKey: windowKey, updatedAt: new Date(clockNow()).toISOString() })
        .catch((e) => console.error("[celebration] não foi possível gravar o fechamento", e));
    }
  }, []);

  return { data, error: data ? null : error, dismissCelebration };
}
