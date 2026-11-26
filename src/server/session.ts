/**
 * Sessão da nuvem (só no servidor).
 *
 * Cookie `swc_sessao` = base64url(JSON) + "." + HMAC-SHA256, HttpOnly.
 * Papéis:
 *  - "admin":    lê e grava (entrou com ADMIN_SENHA);
 *  - "exibicao": só lê (entrou com TABLET_CHAVE, ou um admin rebaixou o aparelho).
 *
 * O segredo de assinatura deriva das senhas: trocar ADMIN_SENHA ou
 * TABLET_CHAVE na Vercel desconecta todos os aparelhos.
 */

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type Role = "admin" | "exibicao";
export const COOKIE = "swc_sessao";

const DAY = 86400;
/** Chromium limita cookies a 400 dias. */
export const MAX_AGE: Record<Role, number> = { admin: 180 * DAY, exibicao: 400 * DAY };

interface Payload {
  r: Role;
  e: number; // expira (ms)
}

export interface CloudConfig {
  adminPassword: string;
  displayKey: string;
  hasStorage: boolean;
  devDir: string;
}

export function readConfig(): CloudConfig {
  return {
    adminPassword: process.env.ADMIN_SENHA || "",
    displayKey: process.env.TABLET_CHAVE || "",
    hasStorage: !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID || process.env.NUVEM_DEV_DIR),
    devDir: process.env.NUVEM_DEV_DIR || "",
  };
}

/** O que falta configurar na Vercel (vazio = pronto). */
export function missingConfig(c: CloudConfig): string[] {
  const out: string[] = [];
  if (!c.hasStorage) out.push("Armazenamento Blob conectado ao projeto");
  if (!c.adminPassword) out.push("Variável ADMIN_SENHA");
  else if (c.adminPassword.length < 8) out.push("ADMIN_SENHA com pelo menos 8 caracteres");
  if (c.displayKey && c.displayKey.length < 8) out.push("TABLET_CHAVE com pelo menos 8 caracteres");
  return out;
}

function secret(c: CloudConfig): Buffer {
  const s = process.env.SESSAO_SEGREDO || "swc|" + c.adminPassword + "|" + c.displayKey;
  return createHash("sha256").update(s).digest();
}

function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function sign(data: string, c: CloudConfig): string {
  return b64url(createHmac("sha256", secret(c)).update(data).digest());
}

/** Assina qualquer objeto pequeno (usado no pareamento do tablet). */
export function signObject(obj: unknown, c: CloudConfig): string {
  const data = b64url(Buffer.from(JSON.stringify(obj)));
  return data + "." + sign(data, c);
}

export function verifyObject<T>(token: string | undefined, c: CloudConfig): T | null {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const data = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(sign(data, c));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function createToken(role: Role, now: number, c: CloudConfig): string {
  const data = b64url(Buffer.from(JSON.stringify({ r: role, e: now + MAX_AGE[role] * 1000 } as Payload)));
  return data + "." + sign(data, c);
}

export function verifyToken(token: string | undefined, now: number, c: CloudConfig): Role | null {
  if (!token || missingConfig(c).length) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const data = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(sign(data, c));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as Payload;
    if ((p.r !== "admin" && p.r !== "exibicao") || typeof p.e !== "number" || p.e < now) return null;
    return p.r;
  } catch {
    return null;
  }
}

function equalsSecret(a: string, b: string): boolean {
  if (!b) return false;
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** Qual papel essa senha dá (ou null). */
export function roleForPassword(password: string, c: CloudConfig): Role | null {
  if (equalsSecret(password, c.adminPassword)) return "admin";
  if (equalsSecret(password, c.displayKey)) return "exibicao";
  return null;
}

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.get("cookie") || "";
  const parts = header.split(";");
  for (const p of parts) {
    const i = p.indexOf("=");
    if (i > 0 && p.slice(0, i).trim() === name) return decodeURIComponent(p.slice(i + 1).trim());
  }
  return undefined;
}

export function sessionRole(req: Request, now = Date.now()): Role | null {
  return verifyToken(readCookie(req, COOKIE), now, readConfig());
}

function isHttps(req: Request): boolean {
  const proto = req.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0]!.trim() === "https";
  return new URL(req.url).protocol === "https:";
}

export function sessionCookie(req: Request, token: string, role: Role): string {
  return (
    COOKIE + "=" + token + "; Path=/; Max-Age=" + MAX_AGE[role] + "; HttpOnly; SameSite=Lax" + (isHttps(req) ? "; Secure" : "")
  );
}

export function clearCookie(req: Request): string {
  return COOKIE + "=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax" + (isHttps(req) ? "; Secure" : "");
}

/** Bloqueia pedidos de gravação vindos de outro site (além do SameSite). */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // navegadores antigos não mandam Origin em todo pedido
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}
