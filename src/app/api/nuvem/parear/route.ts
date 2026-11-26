/**
 * /api/nuvem/parear/ — conectar um aparelho SEM digitar senha nele.
 *
 *  1. O tablet pede um código  → { acao: "iniciar" }  → código de 6 dígitos + bilhete assinado.
 *  2. No computador (já como administração) → { acao: "aprovar", codigo, papel }.
 *  3. O tablet confere a cada poucos segundos → { acao: "verificar", bilhete } → recebe a sessão.
 *
 * O código vale 10 minutos e só funciona uma vez. Sem o bilhete (que só o
 * tablet que pediu o código tem), a aprovação não serve para outro aparelho.
 */
import { randomBytes, randomInt } from "node:crypto";
import { getCloudStore } from "@/server/cloudStore";
import {
  createToken,
  json,
  missingConfig,
  readConfig,
  sameOrigin,
  sessionCookie,
  sessionRole,
  signObject,
  verifyObject,
  type Role,
} from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_MS = 10 * 60 * 1000;
const CODE = /^[0-9]{6}$/;
const pairPath = (code: string) => "nuvem/pareamento/" + code + ".json";

interface Ticket {
  c: string; // código
  n: string; // identificador do pedido
  e: number; // expira (ms)
}
interface Approval {
  role: Role;
  e: number;
}

export async function POST(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return json(403, { error: "Origem não permitida." });
  const cfg = readConfig();
  if (missingConfig(cfg).length) return json(503, { error: "A nuvem ainda não foi configurada na Vercel." });
  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    /* vazio */
  }
  const now = Date.now();
  const store = getCloudStore();

  if (body.acao === "iniciar") {
    const code = String(randomInt(0, 1000000)).padStart(6, "0");
    const ticket = signObject({ c: code, n: randomBytes(12).toString("hex"), e: now + VALID_MS } as Ticket, cfg);
    return json(200, { codigo: code, bilhete: ticket, expiraEm: now + VALID_MS });
  }

  if (body.acao === "aprovar") {
    if (sessionRole(req) !== "admin") return json(403, { error: "Entre com a senha de administração." });
    const code = String(body.codigo || "").replace(/\D/g, "");
    if (!CODE.test(code)) return json(400, { error: "O código tem 6 números." });
    const role: Role = body.papel === "exibicao" ? "exibicao" : "admin";
    const approval: Approval = { role, e: now + VALID_MS };
    await store.write(pairPath(code), new TextEncoder().encode(JSON.stringify(approval)), "application/json");
    return json(200, { ok: true });
  }

  if (body.acao === "verificar") {
    const t = verifyObject<Ticket>(typeof body.bilhete === "string" ? body.bilhete : undefined, cfg);
    if (!t || !CODE.test(t.c)) return json(400, { error: "Pedido inválido. Gere um novo código." });
    if (t.e < now) return json(410, { error: "O código expirou. Gere um novo." });
    const r = await store.read(pairPath(t.c), { fresh: true });
    if (!r || r.status !== 200) return json(200, { pendente: true });
    let a: Approval | null = null;
    try {
      a = JSON.parse(new TextDecoder().decode(r.body)) as Approval;
    } catch {
      /* corrompido */
    }
    await store.remove([pairPath(t.c)]).catch(() => undefined); // uso único
    if (!a || a.e < now || (a.role !== "admin" && a.role !== "exibicao")) {
      return json(410, { error: "A aprovação expirou. Gere um novo código." });
    }
    return json(200, { role: a.role }, { "Set-Cookie": sessionCookie(req, createToken(a.role, now, cfg), a.role) });
  }

  return json(400, { error: "Ação desconhecida." });
}
