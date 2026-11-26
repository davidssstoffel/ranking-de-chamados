/**
 * /api/nuvem/estado/ — o pacote de dados.
 *  GET  (admin ou exibição): devolve o JSON; com If-None-Match devolve 304 se não mudou.
 *  PUT  (admin): { ifMatch, state } — grava só se ninguém gravou antes (senão 409 + versão atual).
 */
import { parseCloudState } from "@/cloud/state";
import { getCloudStore, PreconditionFailed, STATE_PATH } from "@/server/cloudStore";
import { json, sameOrigin, sessionRole } from "@/server/session";
import { publishVersion } from "@/server/realtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 4 * 1024 * 1024; // limite de corpo das funções da Vercel: 4,5 MB
const PRIVATE = { "Cache-Control": "private, no-cache" };

export async function GET(req: Request): Promise<Response> {
  if (!sessionRole(req)) return json(401, { error: "Aparelho não conectado." });
  const ifNoneMatch = req.headers.get("if-none-match") || undefined;
  // ?fresh=1: o aparelho soube (pelo Redis) que mudou — lê sem o cache do Blob.
  const fresh = new URL(req.url).searchParams.get("fresh") === "1";
  try {
    const r = await getCloudStore().read(STATE_PATH, { ifNoneMatch, fresh });
    if (!r) return json(404, { vazio: true });
    if (r.status === 304) return new Response(null, { status: 304, headers: { ETag: r.etag, ...PRIVATE } });
    return new Response(Buffer.from(r.body), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8", ETag: r.etag, ...PRIVATE },
    });
  } catch (e) {
    return json(502, { error: "Não foi possível ler a nuvem: " + (e instanceof Error ? e.message : String(e)) });
  }
}

export async function PUT(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return json(403, { error: "Origem não permitida." });
  if (sessionRole(req) !== "admin") return json(403, { error: "Somente a administração pode enviar alterações." });
  const len = Number(req.headers.get("content-length") || 0);
  if (len > MAX_BYTES) return json(413, { error: "Dados grandes demais para a nuvem (máximo 4 MB)." });
  let ifMatch: string | null = null;
  let bodyText = "";
  // Horário do servidor: o mesmo relógio para todos os aparelhos.
  const savedAt = new Date().toISOString();
  try {
    const body = (await req.json()) as { ifMatch?: unknown; state?: unknown };
    ifMatch = typeof body.ifMatch === "string" && body.ifMatch ? body.ifMatch : null;
    bodyText = JSON.stringify({ ...parseCloudState(JSON.stringify(body.state)), savedAt });
  } catch (e) {
    return json(400, { error: e instanceof Error ? e.message : "Dados inválidos." });
  }
  const bytes = new TextEncoder().encode(bodyText);
  if (bytes.byteLength > MAX_BYTES) return json(413, { error: "Dados grandes demais para a nuvem (máximo 4 MB)." });
  const store = getCloudStore();
  try {
    const { etag } = await store.write(STATE_PATH, bytes, "application/json", ifMatch);
    // Avisa os outros aparelhos na hora (se o Redis estiver configurado).
    await publishVersion({ etag, savedAt }).catch((e) => console.error("[nuvem] aviso em tempo real falhou:", e));
    return json(200, { etag, savedAt });
  } catch (e) {
    if (e instanceof PreconditionFailed) {
      // Outro aparelho gravou antes: devolve a versão atual (sem cache) para juntar.
      let cur = null;
      try {
        cur = await store.read(STATE_PATH, { fresh: true });
      } catch (re) {
        console.error("[nuvem] leitura após conflito falhou:", re);
      }
      if (cur && cur.status === 200) {
        return json(409, { etag: cur.etag, state: JSON.parse(new TextDecoder().decode(cur.body)) });
      }
      // Gravação recusada, mas a versão atual não pôde ser lida: é falha de leitura, não conflito.
      return json(502, { error: "A nuvem recusou a gravação e não foi possível ler a versão atual. Abra /api/nuvem/diagnostico/ no computador e envie o resultado." });
    }
    return json(502, { error: "Não foi possível gravar na nuvem: " + (e instanceof Error ? e.message : String(e)) });
  }
}
