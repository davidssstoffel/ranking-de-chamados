/** POST /api/nuvem/entrar/ { senha } — conecta este aparelho (admin ou exibição). */
import { createToken, json, missingConfig, readConfig, roleForPassword, sameOrigin, sessionCookie } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return json(403, { error: "Origem não permitida." });
  const c = readConfig();
  if (missingConfig(c).length) return json(503, { error: "A nuvem ainda não foi configurada na Vercel." });
  let senha = "";
  try {
    const body = (await req.json()) as { senha?: unknown };
    if (typeof body.senha === "string") senha = body.senha.slice(0, 200);
  } catch {
    /* corpo inválido */
  }
  const role = roleForPassword(senha, c);
  if (!role) {
    await delay(1000); // atrasa tentativas de adivinhar
    return json(401, { error: "Senha incorreta." });
  }
  return json(200, { role }, { "Set-Cookie": sessionCookie(req, createToken(role, Date.now(), c), role) });
}
