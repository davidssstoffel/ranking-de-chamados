/**
 * /api/nuvem/avatar/?id=<id>&parte=<n> — imagens em partes de até 3 MB
 * (a Vercel limita corpo de requisição/resposta a 4,5 MB).
 *  GET (admin ou exibição) · PUT (admin, corpo = bytes) · DELETE ?id=&partes=<n> (admin)
 */
import { avatarPath, getCloudStore } from "@/server/cloudStore";
import { json, sameOrigin, sessionRole } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID = /^[A-Za-z0-9-]{1,80}$/;
const MAX_PART = 3.5 * 1024 * 1024;

function params(req: Request): { id: string; part: number } | null {
  const u = new URL(req.url);
  const id = u.searchParams.get("id") || "";
  const part = parseInt(u.searchParams.get("parte") || "0", 10);
  if (!ID.test(id) || !(part >= 0 && part < 10)) return null;
  return { id, part };
}

export async function GET(req: Request): Promise<Response> {
  if (!sessionRole(req)) return json(401, { error: "Aparelho não conectado." });
  const p = params(req);
  if (!p) return json(400, { error: "Parâmetros inválidos." });
  const r = await getCloudStore().read(avatarPath(p.id, p.part));
  if (!r || r.status !== 200) return json(404, { error: "Imagem não encontrada." });
  return new Response(Buffer.from(r.body), {
    headers: { "Content-Type": "application/octet-stream", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
  });
}

export async function PUT(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return json(403, { error: "Origem não permitida." });
  if (sessionRole(req) !== "admin") return json(403, { error: "Somente a administração pode enviar imagens." });
  const p = params(req);
  if (!p) return json(400, { error: "Parâmetros inválidos." });
  const body = new Uint8Array(await req.arrayBuffer());
  if (!body.byteLength || body.byteLength > MAX_PART) return json(413, { error: "Parte da imagem com tamanho inválido." });
  await getCloudStore().write(avatarPath(p.id, p.part), body, "application/octet-stream");
  return json(200, { ok: true });
}

export async function DELETE(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return json(403, { error: "Origem não permitida." });
  if (sessionRole(req) !== "admin") return json(403, { error: "Somente a administração pode apagar imagens." });
  const u = new URL(req.url);
  const id = u.searchParams.get("id") || "";
  const parts = Math.min(10, Math.max(1, parseInt(u.searchParams.get("partes") || "1", 10) || 1));
  if (!ID.test(id)) return json(400, { error: "Parâmetros inválidos." });
  const paths: string[] = [];
  for (let i = 0; i < parts; i++) paths.push(avatarPath(id, i));
  await getCloudStore().remove(paths);
  return json(200, { ok: true });
}
