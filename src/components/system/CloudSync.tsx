"use client";

import { useEffect } from "react";
import { startCloudSync } from "@/cloud/client";

/** Liga a sincronização com a nuvem em todas as páginas (se estiver configurada). */
export function CloudSync() {
  useEffect(() => {
    // Modo demonstração usa dados de memória: não sincroniza.
    if (/[?&]demo=1/.test(window.location.search)) return;
    return startCloudSync();
  }, []);
  return null;
}
