/**
 * Detecção de recursos do navegador/WebView.
 * Usado pela página /diagnostico e pelas camadas que precisam de fallback
 * (cache offline, avatares). Nunca presume suporte: sempre testa.
 */

import { isTimeZoneSupported } from "@/lib/time/zoned";

/**
 * Chromium mínimo suportado. O JS é transpilado para Chrome 64 (baseline do
 * Next.js 15), mas o layout usa `gap` em CSS Grid, que exige Chrome 66.
 */
export const MIN_CHROMIUM = 66;
/** Última versão do WebView/Chrome publicada para Android 7 (recomendada). */
export const RECOMMENDED_CHROMIUM = 119;

export type CheckLevel = "obrigatorio" | "recomendado" | "opcional";

export interface CompatCheck {
  id: string;
  label: string;
  ok: boolean;
  level: CheckLevel;
  impact: string;
}

export function getChromiumVersion(ua: string = navigator.userAgent): number | null {
  const m = /Chrom(?:e|ium)\/(\d+)/.exec(ua);
  return m ? parseInt(m[1]!, 10) : null;
}

function cssSupports(prop: string, value: string): boolean {
  try {
    return typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports(prop, value);
  } catch {
    return false;
  }
}

/** `gap` em flexbox (Chrome 84+) não é detectável por CSS.supports: mede. */
function supportsFlexGap(): boolean {
  try {
    const el = document.createElement("div");
    el.style.display = "flex";
    el.style.flexDirection = "column";
    el.style.rowGap = "1px";
    el.style.position = "absolute";
    el.style.visibility = "hidden";
    el.appendChild(document.createElement("div"));
    el.appendChild(document.createElement("div"));
    document.body.appendChild(el);
    const ok = el.scrollHeight === 1;
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function hasLocalStorage(): boolean {
  try {
    const k = "__swc_probe__";
    window.localStorage.setItem(k, "1");
    window.localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

function hasCanvas2D(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext && c.getContext("2d"));
  } catch {
    return false;
  }
}

export function runSyncChecks(timeZone: string): CompatCheck[] {
  const w = window as unknown as Record<string, unknown>;
  const chromium = getChromiumVersion();
  return [
    {
      id: "chromium",
      label: "Versão do Chromium/WebView ≥ " + MIN_CHROMIUM + (chromium ? " (detectado: " + chromium + ")" : " (não detectado)"),
      ok: chromium === null ? true : chromium >= MIN_CHROMIUM,
      level: "obrigatorio",
      impact: "Abaixo disso o JavaScript do Next.js pode não executar.",
    },
    {
      id: "chromium-recommended",
      label: "Chromium/WebView ≥ " + RECOMMENDED_CHROMIUM + " (última para Android 7)",
      ok: chromium === null ? true : chromium >= RECOMMENDED_CHROMIUM,
      level: "recomendado",
      impact: "Versões antigas têm falhas de segurança e desempenho pior.",
    },
    { id: "promise", label: "Promise", ok: typeof Promise !== "undefined", level: "obrigatorio", impact: "Base de todo o app." },
    { id: "fetch", label: "fetch()", ok: typeof fetch === "function", level: "recomendado", impact: "Previsão do tempo (o Next injeta polyfill se faltar)." },
    { id: "indexeddb", label: "IndexedDB", ok: typeof w.indexedDB !== "undefined", level: "obrigatorio", impact: "Sem ele, os dados ficam só em memória e somem ao recarregar." },
    { id: "intl-tz", label: "Intl com fuso " + timeZone, ok: isTimeZoneSupported(timeZone), level: "obrigatorio", impact: "Sem ele, usa o fuso do próprio tablet." },
    { id: "format-to-parts", label: "Intl.DateTimeFormat#formatToParts", ok: typeof Intl !== "undefined" && typeof Intl.DateTimeFormat.prototype.formatToParts === "function", level: "opcional", impact: "Há fallback por texto." },
    { id: "css-grid", label: "CSS Grid", ok: cssSupports("display", "grid"), level: "obrigatorio", impact: "Layout em colunas do painel." },
    { id: "css-vars", label: "Variáveis CSS", ok: cssSupports("--x", "0"), level: "obrigatorio", impact: "Temas claro/escuro." },
    { id: "flex-gap", label: "gap em flexbox", ok: supportsFlexGap(), level: "opcional", impact: "Sem ele, espaçamentos usam margens (o layout evita depender disso)." },
    { id: "canvas", label: "Canvas 2D", ok: hasCanvas2D(), level: "recomendado", impact: "Confetes e redimensionamento de avatares." },
    { id: "local-storage", label: "localStorage", ok: hasLocalStorage(), level: "opcional", impact: "Usado só como espelho de preferências." },
    { id: "service-worker", label: "Service Worker", ok: "serviceWorker" in navigator, level: "opcional", impact: "Funcionamento offline após o primeiro acesso." },
    { id: "cache-api", label: "Cache Storage", ok: typeof w.caches !== "undefined", level: "opcional", impact: "Funcionamento offline após o primeiro acesso." },
    { id: "storage-persist", label: "navigator.storage.persist()", ok: !!(navigator.storage && typeof navigator.storage.persist === "function"), level: "opcional", impact: "Reduz o risco de o navegador apagar os dados." },
    { id: "visibility", label: "Page Visibility API", ok: typeof document.visibilityState === "string", level: "recomendado", impact: "Recalcular estado ao voltar do segundo plano." },
    { id: "secure-context", label: "Contexto seguro (HTTPS)", ok: !!w.isSecureContext, level: "recomendado", impact: "Service Worker e armazenamento persistente exigem HTTPS." },
  ];
}
