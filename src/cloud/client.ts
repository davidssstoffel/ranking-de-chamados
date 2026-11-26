"use client";

/**
 * Estado da nuvem no navegador (um por página) e o ciclo automático:
 *  - confere a nuvem a cada 2 min, ao voltar a conexão e ao reabrir a tela;
 *  - na administração, envia ~3 s depois de cada alteração salva;
 *  - sem internet, nada quebra: o aparelho continua com os dados locais.
 *
 * Por que 2 min (e não 1): o plano gratuito do Vercel Blob tem cota mensal
 * de operações; as leituras vêm do cache (grátis) e o cache leva até ~60 s
 * para refletir uma gravação, então conferir mais vezes não adiantaria.
 */

import { useSyncExternalStore } from "react";
import { getStorage } from "@/storage";
import { onDataChanged } from "@/storage/events";
import { CloudAuthError, forgetCloudBase, httpCloudApi, syncOnce, type CloudRole, type SyncResult } from "./sync";

export const POLL_MS = 2 * 60 * 1000;
const PUSH_DEBOUNCE_MS = 1000;
/** Com Redis: confere a versão a cada 15 s (1 comando barato). */
export const REALTIME_MS = 15 * 1000;
const LOCK_KEY = "swc-cloud-sync-lock";
const LOCK_TTL_MS = 2 * 60 * 1000;

export interface CloudStatus {
  loaded: boolean;
  /** A nuvem foi ativada na Vercel (há Blob ou ADMIN_SENHA). */
  enabled: boolean;
  /** Configuração completa (pode conectar). */
  ready: boolean;
  missing: string[];
  role: CloudRole | null;
  hasDisplayKey: boolean;
  syncing: boolean;
  lastSyncAt: number | null;
  lastResult: SyncResult | null;
  lastError: string | null;
  /** Desde quando está falhando (para avisar só se demorar). */
  failingSince: number | null;
  /** Não foi possível consultar o servidor (sem internet, por exemplo). */
  offline: boolean;
  /** Servidor tem o aviso em tempo real (Redis) configurado. */
  realtime: boolean;
}

let status: CloudStatus = {
  loaded: false,
  enabled: false,
  ready: false,
  missing: [],
  role: null,
  hasDisplayKey: false,
  syncing: false,
  lastSyncAt: null,
  lastResult: null,
  lastError: null,
  failingSince: null,
  offline: false,
  realtime: false,
};
const listeners = new Set<() => void>();

function set(patch: Partial<CloudStatus>): void {
  status = { ...status, ...patch };
  listeners.forEach((l) => l());
}

export function getCloudStatus(): CloudStatus {
  return status;
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useCloudStatus(): CloudStatus {
  return useSyncExternalStore(subscribe, getCloudStatus, getCloudStatus);
}

const CRED: RequestInit = { credentials: "same-origin", cache: "no-store" };

export async function refreshCloudStatus(): Promise<CloudStatus> {
  try {
    const r = await fetch("/api/nuvem/status/", CRED);
    if (!r.ok) throw new Error("status " + r.status);
    const j = (await r.json()) as {
      enabled: boolean;
      ready: boolean;
      missing: string[];
      role: CloudRole | null;
      displayKey: boolean;
      realtime?: boolean;
      build?: string;
    };
    maybeReloadForNewVersion(j.build);
    set({
      loaded: true,
      offline: false,
      enabled: j.enabled,
      ready: j.ready,
      missing: j.missing || [],
      role: j.role,
      hasDisplayKey: j.displayKey,
      realtime: !!j.realtime,
    });
  } catch {
    // Sem servidor (offline ou site estático): segue com o que já se sabia.
    set({ loaded: true, offline: true });
  }
  return status;
}

function acquireLock(): boolean {
  try {
    const v = Number(window.localStorage.getItem(LOCK_KEY) || 0);
    if (v && Date.now() - v < LOCK_TTL_MS) return false;
    window.localStorage.setItem(LOCK_KEY, String(Date.now()));
    return true;
  } catch {
    return true;
  }
}

function releaseLock(): void {
  try {
    window.localStorage.removeItem(LOCK_KEY);
  } catch {
    /* ignora */
  }
}

let running: Promise<SyncResult | null> | null = null;
let applying = false;
/** ETag da versão que este aparelho já tem (para comparar com o aviso em tempo real). */
let knownEtag: string | null = null;

/**
 * Sincroniza agora. `force` ignora a trava entre abas (ação do usuário).
 * Devolve null se não havia o que fazer (nuvem desligada, não conectado).
 */
export function syncCloudNow(opts: { force?: boolean; mode?: "juntar" | "nuvem"; fresh?: boolean } = {}): Promise<SyncResult | null> {
  if (running) return running;
  const role = status.role;
  if (!status.ready || !role) return Promise.resolve(null);
  if (!opts.force && !acquireLock()) return Promise.resolve(null);
  set({ syncing: true });
  running = (async () => {
    try {
      const { store } = await getStorage();
      applying = true;
      const r = await syncOnce(store, httpCloudApi, { role, mode: opts.mode, fresh: opts.fresh });
      knownEtag = r.etag;
      set({ lastSyncAt: Date.now(), lastResult: r, lastError: null, failingSince: null, offline: false });
      return r;
    } catch (e) {
      if (e instanceof CloudAuthError) {
        // Sessão expirou ou as senhas foram trocadas na Vercel.
        set({ role: null, lastError: e.message });
        await refreshCloudStatus();
      } else {
        set({ lastError: e instanceof Error ? e.message : String(e), failingSince: status.failingSince || Date.now() });
      }
      throw e;
    } finally {
      applying = false;
      running = null;
      releaseLock();
      set({ syncing: false });
    }
  })();
  return running;
}

async function post(path: string, body?: unknown): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const r = await fetch(path, {
    ...CRED,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? "{}" : JSON.stringify(body),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await r.json()) as Record<string, unknown>;
  } catch {
    /* sem corpo */
  }
  return { ok: r.ok, status: r.status, data };
}

/** Conecta este aparelho. Devolve o papel ou lança erro com mensagem amigável. */
export async function cloudLogin(senha: string): Promise<CloudRole> {
  const r = await post("/api/nuvem/entrar/", { senha });
  if (!r.ok) throw new Error(typeof r.data.error === "string" ? r.data.error : "Não foi possível conectar.");
  const role = r.data.role as CloudRole;
  set({ role, lastError: null });
  return role;
}

// ---------------------------------------------------------------------------
// Pareamento: conectar o tablet sem digitar nada nele
// ---------------------------------------------------------------------------

export interface PairTicket {
  codigo: string;
  bilhete: string;
  expiraEm: number;
}

/** No tablet: pede um código de 6 números para mostrar na tela. */
export async function pairStart(): Promise<PairTicket> {
  const r = await post("/api/nuvem/parear/", { acao: "iniciar" });
  if (!r.ok) throw new Error(typeof r.data.error === "string" ? r.data.error : "Não foi possível gerar o código.");
  return r.data as unknown as PairTicket;
}

/** No tablet: confere se o computador já aprovou. Devolve o papel, ou null se ainda pendente. */
export async function pairCheck(bilhete: string): Promise<CloudRole | null> {
  const r = await post("/api/nuvem/parear/", { acao: "verificar", bilhete });
  if (!r.ok) throw new Error(typeof r.data.error === "string" ? r.data.error : "Falha ao conferir o código.");
  if (r.data.pendente) return null;
  const role = r.data.role as CloudRole;
  set({ role, lastError: null });
  return role;
}

/** No computador (administração): aprova o código mostrado no tablet. */
export async function pairApprove(codigo: string, papel: CloudRole): Promise<void> {
  const r = await post("/api/nuvem/parear/", { acao: "aprovar", codigo, papel });
  if (!r.ok) throw new Error(typeof r.data.error === "string" ? r.data.error : "Não foi possível aprovar.");
}

/** Deixa este aparelho só recebendo (sem poder alterar). */
export async function cloudBecomeDisplay(): Promise<void> {
  const r = await post("/api/nuvem/exibicao/");
  if (!r.ok) throw new Error(typeof r.data.error === "string" ? r.data.error : "Não foi possível mudar o modo.");
  set({ role: "exibicao" });
}

/** Desconecta. Os dados continuam neste aparelho, mas deixam de ser atualizados. */
export async function cloudLogout(): Promise<void> {
  await post("/api/nuvem/sair/").catch(() => undefined);
  try {
    const { store } = await getStorage();
    await forgetCloudBase(store);
  } catch {
    /* ignora */
  }
  knownEtag = null;
  set({ role: null, lastSyncAt: null, lastResult: null, lastError: null, failingSince: null });
}

/** Versão desta página (definida na publicação). */
const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID || "dev";
let reloadScheduled = false;

/**
 * Saiu uma versão nova do site: telas de exibição (/painel, /ranking) se
 * recarregam sozinhas, quando ninguém está mexendo. O /admin não recarrega
 * (para não perder um formulário pela metade).
 */
function maybeReloadForNewVersion(serverBuild: string | undefined): void {
  if (reloadScheduled || !serverBuild || serverBuild === "dev" || BUILD_ID === "dev" || serverBuild === BUILD_ID) return;
  if (typeof window === "undefined" || !/^\/(painel|ranking)\//.test(window.location.pathname)) return;
  // Trava: recarrega no máximo uma vez para cada versão nova (evita laço infinito).
  try {
    if (window.sessionStorage.getItem("swc-reload-for") === serverBuild) return;
    window.sessionStorage.setItem("swc-reload-for", serverBuild);
  } catch {
    /* sem sessionStorage: segue */
  }
  reloadScheduled = true;
  let lastInput = Date.now();
  const mark = () => (lastInput = Date.now());
  window.addEventListener("pointerdown", mark, true);
  const t = setInterval(() => {
    if (Date.now() - lastInput > 30 * 1000) {
      clearInterval(t);
      window.location.reload();
    }
  }, 5000);
}

let started = false;

/** Inicia o ciclo automático (uma vez por página). */
export function startCloudSync(): () => void {
  if (started || typeof window === "undefined") return () => undefined;
  started = true;
  let pushTimer: ReturnType<typeof setTimeout> | null = null;

  const tick = () => {
    if (navigator.onLine === false) return;
    syncCloudNow().catch(() => undefined);
  };

  refreshCloudStatus().then(tick);
  const poll = setInterval(() => {
    // Revalida sessão, tempo real (Redis) e versão do site a cada ciclo.
    refreshCloudStatus().then(tick);
  }, POLL_MS);
  // Tempo real: pergunta a versão ao servidor; se mudou, baixa na hora (sem cache).
  let checkingVersion = false;
  const checkVersion = async () => {
    if (!status.realtime || !status.role || checkingVersion || running) return;
    if (document.visibilityState !== "visible" || navigator.onLine === false) return;
    checkingVersion = true;
    try {
      const r = await fetch("/api/nuvem/versao/", CRED);
      if (!r.ok) return;
      const v = (await r.json()) as { realtime: boolean; etag: string | null };
      if (v.realtime && v.etag && knownEtag !== null && v.etag !== knownEtag) {
        await syncCloudNow({ fresh: true, force: true }).catch(() => undefined);
      }
    } catch {
      /* sem rede: tenta no próximo ciclo */
    } finally {
      checkingVersion = false;
    }
  };
  const realtimeTimer = setInterval(checkVersion, REALTIME_MS);
  const onVisible = () => document.visibilityState === "visible" && tick();
  const onOnline = () => refreshCloudStatus().then(tick);
  const offChange = onDataChanged(() => {
    if (applying || status.role !== "admin") return;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(tick, PUSH_DEBOUNCE_MS);
  });
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", onOnline);

  return () => {
    started = false;
    clearInterval(poll);
    clearInterval(realtimeTimer);
    if (pushTimer) clearTimeout(pushTimer);
    offChange();
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", onOnline);
  };
}
