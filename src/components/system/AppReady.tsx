"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    __swcReady?: () => void;
  }
}

/** Avisa o script de boot (ES5) que o React iniciou com sucesso. */
export function AppReady() {
  useEffect(() => {
    if (typeof window.__swcReady === "function") window.__swcReady();
  }, []);
  return null;
}
