/** POST /api/nuvem/exibicao/ — admin transforma este aparelho em "só exibição" (sem precisar da TABLET_CHAVE). */
import { createToken, json, readConfig, sameOrigin, sessionCookie, sessionRole } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request): Response {
  if (!sameOrigin(req)) return json(403, { error: "Origem não permitida." });
  if (sessionRole(req) !== "admin") return json(401, { error: "Entre com a senha de administração." });
  return json(200, { role: "exibicao" }, { "Set-Cookie": sessionCookie(req, createToken("exibicao", Date.now(), readConfig()), "exibicao") });
}
