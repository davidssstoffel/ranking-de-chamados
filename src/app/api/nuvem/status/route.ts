/** GET /api/nuvem/status/ — a nuvem está configurada? Este aparelho está conectado? */
import { json, missingConfig, readConfig, sessionRole } from "@/server/session";
import { realtimeEnabled } from "@/server/realtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: Request): Response {
  const c = readConfig();
  const missing = missingConfig(c);
  // Nada configurado: o sistema funciona só com dados locais, como antes.
  const enabled = c.hasStorage || !!c.adminPassword;
  return json(200, {
    enabled,
    ready: enabled && missing.length === 0,
    missing: enabled ? missing : [],
    role: sessionRole(req),
    displayKey: !!c.displayKey,
    realtime: realtimeEnabled(),
    build: process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || "dev",
  });
}
