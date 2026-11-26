/** GET /api/nuvem/versao/ — versão atual do pacote (tempo real via Redis, se configurado). */
import { readVersion, realtimeEnabled } from "@/server/realtime";
import { json, sessionRole } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  if (!sessionRole(req)) return json(401, { error: "Aparelho não conectado." });
  if (!realtimeEnabled()) return json(200, { realtime: false });
  try {
    const v = await readVersion();
    return json(200, { realtime: true, etag: v ? v.etag : null, savedAt: v ? v.savedAt : null });
  } catch (e) {
    return json(200, { realtime: true, etag: null, error: e instanceof Error ? e.message : String(e) });
  }
}
