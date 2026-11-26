/** POST /api/nuvem/sair/ — desconecta este aparelho. */
import { clearCookie, json, sameOrigin } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request): Response {
  if (!sameOrigin(req)) return json(403, { error: "Origem não permitida." });
  return json(200, { ok: true }, { "Set-Cookie": clearCookie(req) });
}
