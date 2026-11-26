"use client";

import { useEffect } from "react";
import { getStorage } from "@/storage";
import { onDataChanged } from "@/storage/events";
import { applyAppearance, loadSettings } from "@/storage/settings";

/**
 * Aplica tema e "reduzir animações" salvos nas configurações em todas as
 * páginas (painel, admin, diagnóstico), e reaplica quando são alterados.
 */
export function ThemeSync() {
  useEffect(() => {
    let alive = true;
    const sync = () => {
      getStorage()
        .then((s) => loadSettings(s.store, new Date().toISOString()))
        .then((settings) => {
          if (alive) applyAppearance(settings);
        })
        .catch(() => undefined);
    };
    sync();
    const off = onDataChanged(sync);
    return () => {
      alive = false;
      off();
    };
  }, []);
  return null;
}
