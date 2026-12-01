/**
 * API do jogo "Andar da TI" (public/andar-da-ti.html).
 *
 *  GET  /api/andar            -> estado público (usuários sem senha + chamados)
 *  POST /api/andar {a: ...}   -> ações: entrar, chamado, excluir, rejeitar,
 *                                senha, usuario (criar/editar/excluir)
 *
 * Usuários, senhas (scrypt com sal) e chamados ficam só no servidor
 * (Vercel Blob privado). O navegador recebe apenas um token assinado
 * (HMAC com ANDAR_SECRET) que vale por 12 horas e deixa de valer quando a
 * senha é trocada.
 */

import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { getCloudStore, PreconditionFailed } from "@/server/cloudStore";
import { readXlsx, serialToBr } from "@/server/xlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PATH = "andar/estado.json";
const TOKEN_TTL = 12 * 3600 * 1000;
const MAX_DESKS = 7;

type Role = "admin" | "user";
interface User { u: string; name: string; role: Role; desk: number; salt: string; h: string; must: boolean; medals?: number }
interface Ticket { id: string; num: string; u: string; name: string; by: string; ts: number; at?: number; dk: string; wk: string; rj?: number; fixed?: number }
/** Acontecimentos que todos os aparelhos encenam (chamar o Thiago, auditoria do relatório). */
interface Ev { id: string; type: "chamar" | "auditoria"; u: string; ts: number; nums?: string[] }
interface Doc { v: 1; rev?: number; lastWk?: string; users: User[]; tickets: Ticket[]; events?: Ev[]; phrases?: Phrase[] }
interface Phrase { id: string; t: string; c: string; by: string }
const PHR_CATS = ["geral", "telefone", "ajuda", "impressora", "rack", "fogo", "obrigado"];

const enc = new TextEncoder();
const dec = new TextDecoder();

function hashPw(pw: string, salt: string): string {
  return scryptSync(pw, salt, 32).toString("hex");
}
function mkUser(u: string, name: string, role: Role, pw: string, desk: number): User {
  const salt = randomBytes(16).toString("hex");
  return { u, name, role, desk, salt, h: hashPw(pw, salt), must: true };
}
function seedDoc(): Doc {
  const pw = "123456";
  return {
    v: 1,
    tickets: [],
    users: [
      mkUser("david", "David", "admin", pw, 1),
      mkUser("taynara", "Taynara", "admin", pw, 4),
      mkUser("daniel", "Daniel", "user", pw, 0),
      mkUser("gustavo", "Gustavo", "user", pw, 2),
      mkUser("samuel", "Samuel", "user", pw, 3),
    ],
  };
}

function secret(): string {
  const s = process.env.ANDAR_SECRET;
  if (!s || s.length < 16) throw new Error("ANDAR_SECRET não configurada");
  return s;
}
function sign(u: User, exp: number): string {
  const body = u.u + "." + exp;
  const mac = createHmac("sha256", secret()).update(body + "." + u.h.slice(0, 16)).digest("hex");
  return Buffer.from(body).toString("base64url") + "." + mac;
}
function verify(doc: Doc, token: string | null): User | null {
  if (!token) return null;
  const [b, mac] = token.split(".");
  if (!b || !mac) return null;
  let body: string;
  try { body = Buffer.from(b, "base64url").toString(); } catch { return null; }
  const i = body.lastIndexOf(".");
  const login = body.slice(0, i), exp = Number(body.slice(i + 1));
  const user = doc.users.find((x) => x.u === login);
  if (!user || !(exp > Date.now())) return null;
  const want = createHmac("sha256", secret()).update(body + "." + user.h.slice(0, 16)).digest("hex");
  const a = Buffer.from(mac), c = Buffer.from(want);
  return a.length === c.length && timingSafeEqual(a, c) ? user : null;
}

/* Datas no fuso do Brasil, no mesmo formato do navegador (ano-mês-dia, sem zero à esquerda). */
function brNow(at?: number): Date {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(at ? new Date(at) : new Date());
  const g = (t: string) => Number(p.find((x) => x.type === t)!.value);
  return new Date(g("year"), g("month") - 1, g("day"));
}
function dayKey(): string {
  const d = brNow();
  return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
}
function weekKey(at?: number): string {
  const d = brNow(at);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
}

/* quanto tempo os eventos ficam na lista (o painel reconstrói a rodada de 20 min a partir deles) */
const EV_KEEP = 40 * 60000;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
function publicState(doc: Doc) {
  return {
    users: doc.users.map((x) => ({ u: x.u, name: x.name, role: x.role, desk: x.desk, medals: x.medals || 0 })),
    // Semana atual + chamados de semanas anteriores rejeitados/refeitos nesta semana (para a animação do incêndio).
    tickets: doc.tickets.filter((t) => t.wk === weekKey() || (!!t.rj && weekKey(Math.max(t.rj, t.fixed || 0)) === weekKey())),
    phrases: (doc.phrases || []).map((x) => ({ id: x.id, t: x.t, c: x.c })),
    rev: doc.rev || 0,
    events: (doc.events || []).filter((e) => e.ts > Date.now() - EV_KEEP),
    wk: weekKey(),
    dk: dayKey(),
    now: Date.now(),
  };
}

async function readDoc(fresh: boolean): Promise<{ doc: Doc; etag: string | null }> {
  const r = await getCloudStore().read(PATH, { fresh });
  if (!r || r.status !== 200) return { doc: seedDoc(), etag: null };
  return { doc: JSON.parse(dec.decode(r.body)) as Doc, etag: r.etag };
}
async function writeDoc(doc: Doc, etag: string | null): Promise<void> {
  await getCloudStore().write(PATH, enc.encode(JSON.stringify(doc)), "application/json", etag);
}

/** Virou a semana: quem mais fechou chamados na semana que passou ganha uma medalha (empate: todos os empatados). */
function rollWeek(doc: Doc): boolean {
  const wk = weekKey();
  if (!doc.lastWk) { doc.lastWk = wk; return true; }
  if (doc.lastWk === wk) return false;
  const cnt: Record<string, number> = {};
  doc.tickets.filter((t) => t.wk === doc.lastWk).forEach((t) => { cnt[t.u] = (cnt[t.u] || 0) + 1; });
  const max = Math.max(0, ...Object.values(cnt));
  if (max > 0) {
    Object.keys(cnt).forEach((login) => {
      const u = doc.users.find((x) => x.u === login);
      if (u && cnt[login] === max) u.medals = (u.medals || 0) + 1;
    });
  }
  doc.lastWk = wk;
  return true;
}
function pushEvent(doc: Doc, type: Ev["type"], u: string, nums?: string[]) {
  const evs = (doc.events || []).filter((e) => e.ts > Date.now() - EV_KEEP);
  evs.push({ id: "e" + randomBytes(5).toString("hex"), type, u, ts: Date.now(), nums });
  doc.events = evs;
}

/** Lê, aplica a mudança e grava; se outro aparelho gravou no meio, tenta de novo. */
async function mutate<T>(fn: (doc: Doc) => T): Promise<{ doc: Doc; out: T }> {
  for (let i = 0; i < 5; i++) {
    const { doc, etag } = await readDoc(true);
    rollWeek(doc);
    const out = fn(doc);
    doc.rev = (doc.rev || 0) + 1;
    // Histórico de chamados: guarda cerca de 5 anos (a tela principal só recebe a semana atual).
    const cut = Date.now() - 1830 * 86400000;
    doc.tickets = doc.tickets.filter((t) => t.ts > cut);
    // Nunca há chamado duplicado: de cada número fica só o primeiro registrado.
    const first: Record<string, Ticket> = {};
    for (const t of doc.tickets) {
      const k = nk(t.num), f = first[k];
      if (!f || (t.at ?? t.ts) < (f.at ?? f.ts)) first[k] = t;
    }
    doc.tickets = doc.tickets.filter((t) => first[nk(t.num)] === t);
    try {
      await writeDoc(doc, etag);
      return { doc, out };
    } catch (e) {
      if (e instanceof PreconditionFailed) continue;
      throw e;
    }
  }
  throw new Error("Muitos acessos ao mesmo tempo. Tente de novo.");
}

class Fail extends Error {
  status: number;
  constructor(status: number, msg: string) {
    super(msg);
    this.status = status;
  }
}
const LOGIN_RE = /^[a-z0-9._-]{3,20}$/;
const nk = (n: string) => String(n || "").replace(/^#/, "").toLowerCase();
const NUM_RE = /^[A-Za-z0-9#._/-]{1,20}$/;

/* Limite simples de tentativas de senha por login (na memória da instância). */
const fails = new Map<string, { n: number; until: number }>();

export async function GET(req: Request): Promise<Response> {
  try {
    if (new URL(req.url).searchParams.get("hist")) {
      const { doc: hd } = await readDoc(false);
      const all = hd.tickets.slice().sort((a, b) => b.ts - a.ts);
      return json(200, { tickets: all, total: all.length, now: Date.now() });
    }
    const { doc, etag } = await readDoc(false);
    if (etag === null) {
      // Primeiro acesso: grava os usuários iniciais.
      try { doc.lastWk = weekKey(); await writeDoc(doc, null); } catch { /* outro aparelho já criou */ }
    } else if (doc.lastWk !== weekKey()) {
      const r = await mutate(() => true);
      return json(200, publicState(r.doc));
    }
    return json(200, publicState(doc));
  } catch (e) {
    return json(500, { error: (e as Error).message });
  }
}

export async function POST(req: Request): Promise<Response> {
  let b: Record<string, unknown>;
  try { b = (await req.json()) as Record<string, unknown>; } catch { return json(400, { error: "Pedido inválido." }); }
  const a = String(b.a || "");
  const token = (req.headers.get("authorization") || "").replace(/^Bearer /, "") || null;
  const str = (k: string, max = 200) => String(b[k] ?? "").slice(0, max);

  try {
    if (a === "entrar") {
      const login = str("u", 40).trim().toLowerCase();
      const f = fails.get(login);
      if (f && f.until > Date.now()) return json(429, { error: "Muitas tentativas. Aguarde alguns segundos." });
      const { doc, etag } = await readDoc(true);
      if (etag === null) { try { doc.lastWk = weekKey(); await writeDoc(doc, null); } catch { /* ok */ } }
      const u = doc.users.find((x) => x.u === login);
      const ok = !!u && (() => { const x = Buffer.from(hashPw(str("p", 200), u.salt)), y = Buffer.from(u.h); return x.length === y.length && timingSafeEqual(x, y); })();
      if (!u || !ok) {
        const n = (f?.n || 0) + 1;
        fails.set(login, { n: n >= 5 ? 0 : n, until: n >= 5 ? Date.now() + 30000 : 0 });
        return json(401, { error: "Usuário ou senha incorretos." });
      }
      fails.delete(login);
      return json(200, { token: sign(u, Date.now() + TOKEN_TTL), me: { u: u.u, name: u.name, role: u.role, must: u.must }, state: publicState(doc) });
    }

    // Daqui em diante é preciso estar autenticado.
    const { doc: cur } = await readDoc(false);
    let me = verify(cur, token);
    if (!me) {
      const fresh = await readDoc(true);
      me = verify(fresh.doc, token);
    }
    if (!me) throw new Fail(401, "Sessão expirada. Entre novamente.");
    const meLogin = me.u;
    const isAdmin = me.role === "admin";

    const run = async <T,>(fn: (doc: Doc, self: User) => T) => {
      const { doc, out } = await mutate((d) => {
        const self = d.users.find((x) => x.u === meLogin);
        if (!self) throw new Fail(401, "Sessão expirada. Entre novamente.");
        return fn(d, self);
      });
      return json(200, { ok: true, out, state: publicState(doc) });
    };

    if (a === "chamado") {
      const num = str("num", 20).trim();
      if (!num) throw new Fail(400, "Informe o número do chamado.");
      if (!NUM_RE.test(num)) throw new Fail(400, "Use só letras, números e # . _ / - no número.");
      const forLogin = isAdmin && b.u ? str("u", 40) : meLogin;
      return await run((doc, self) => {
        const owner = doc.users.find((x) => x.u === forLogin);
        if (!owner) throw new Fail(400, "Usuário não encontrado.");
        const wk = weekKey();
        const dup = doc.tickets.find((t) => nk(t.num) === nk(num));
        if (dup) throw new Fail(409, "O chamado " + num + " já foi registrado por " + dup.name + ".");
        const t: Ticket = { id: "t" + randomBytes(5).toString("hex"), num, u: owner.u, name: owner.name, by: self.u, ts: Date.now(), at: Date.now(), dk: dayKey(), wk };
        doc.tickets.push(t);
        return t;
      });
    }

    if (a === "senha") {
      const p0 = str("p0"), p1 = str("p1");
      if (p1.length < 6) throw new Fail(400, "A nova senha precisa ter ao menos 6 caracteres.");
      if (p1 === p0) throw new Fail(400, "Escolha uma senha diferente da atual.");
      return await run((doc, self) => {
        const x = Buffer.from(hashPw(p0, self.salt)), y = Buffer.from(self.h);
        if (x.length !== y.length || !timingSafeEqual(x, y)) throw new Fail(403, "A senha atual não confere.");
        self.salt = randomBytes(16).toString("hex");
        self.h = hashPw(p1, self.salt);
        self.must = false;
        return { token: sign(self, Date.now() + TOKEN_TTL) };
      });
    }

    if (a === "concluir") {
      const id = str("id", 40);
      return await run((doc, self) => {
        const t = doc.tickets.find((x) => x.id === id);
        if (!t) throw new Fail(404, "Chamado não encontrado.");
        if (t.u !== self.u && self.role !== "admin") throw new Fail(403, "Só o dono do chamado pode concluí-lo.");
        if (!t.rj || t.fixed) throw new Fail(400, "Esse chamado não está rejeitado.");
        t.fixed = Date.now();
        return true;
      });
    }

    if (a === "chamar") {
      return await run((doc, self) => {
        const last = (doc.events || []).filter((e) => e.type === "chamar" && e.u === self.u).sort((x, y) => y.ts - x.ts)[0];
        if (last && Date.now() - last.ts < 4 * 60000) throw new Fail(429, "Você já chamou o Thiago agora há pouco. Aguarde alguns minutos.");
        pushEvent(doc, "chamar", self.u);
        return true;
      });
    }

    if (a === "rejeitar") {
      const id = str("id", 40);
      return await run((doc, self) => {
        const t = doc.tickets.find((x) => x.id === id);
        if (!t) throw new Fail(404, "Chamado não encontrado.");
        if (t.u !== self.u && self.role !== "admin") throw new Fail(403, "Você só pode rejeitar chamados atribuídos a você.");
        if (t.rj && !t.fixed) return true;
        t.rj = Date.now();
        delete t.fixed;
        return true;
      });
    }

    // Ações só de administrador.
    if (!isAdmin) throw new Fail(403, "Apenas administradores podem fazer isso.");

    if (a === "frase_add") {
      const t = str("text", 120).replace(/\s+/g, " ").trim(), c = str("cat", 20);
      if (t.length < 3 || t.length > 100) throw new Fail(400, "A frase precisa ter de 3 a 100 caracteres.");
      if (!PHR_CATS.includes(c)) throw new Fail(400, "Escolha onde a frase será usada.");
      return await run((doc, self) => {
        const L = (doc.phrases = doc.phrases || []);
        if (L.length >= 200) throw new Fail(400, "Limite de 200 frases extras atingido. Exclua alguma antes.");
        if (L.some((x) => x.t.toLowerCase() === t.toLowerCase() && x.c === c)) throw new Fail(409, "Essa frase já foi adicionada.");
        L.push({ id: "f" + randomBytes(5).toString("hex"), t, c, by: self.u });
        return true;
      });
    }
    if (a === "frase_del") {
      const id = str("id", 40);
      return await run((doc) => {
        const n = (doc.phrases || []).length;
        doc.phrases = (doc.phrases || []).filter((x) => x.id !== id);
        if (doc.phrases.length === n) throw new Fail(404, "Frase não encontrada.");
        return true;
      });
    }

    if (a === "excluir") {
      const id = str("id", 40);
      return await run((doc) => {
        const n = doc.tickets.length;
        doc.tickets = doc.tickets.filter((t) => t.id !== id);
        if (doc.tickets.length === n) throw new Fail(404, "Chamado não encontrado.");
        return true;
      });
    }

    if (a === "planilha") {
      /* Só lê o arquivo e devolve as linhas (código, status, atendente, datas); quem decide é o administrador na tela. */
      const raw = String(b.b64 ?? "");
      if (raw.length < 50 || raw.length > 4_000_000) throw new Fail(400, "Arquivo vazio ou grande demais.");
      let table: string[][];
      try { table = readXlsx(Buffer.from(raw, "base64")); } catch { throw new Fail(400, "Não consegui ler esse arquivo. Salve a planilha como .xlsx ou .csv."); }
      const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
      const hi = table.findIndex((r) => r.some((c) => norm(c) === "codigo") && r.some((c) => norm(c) === "status"));
      if (hi < 0) throw new Fail(400, "Não encontrei as colunas “Código” e “Status” na primeira linha.");
      const hd = (table[hi] ?? []).map(norm);
      const col = (re: RegExp) => hd.findIndex((c) => re.test(c));
      const ic = col(/^codigo$/), is = col(/^status$/), ia = col(/^atendente$/), ib = col(/abertura/), ie = col(/fechamento/);
      const dt = (v: string) => (/^\d+(\.\d+)?$/.test(v) && Number(v) > 30000 ? serialToBr(Number(v)) : v);
      const rows = table.slice(hi + 1).map((r) => ({
        num: String(r[ic] ?? "").replace(/\.0+$/, "").trim().slice(0, 20),
        status: String(r[is] ?? "").trim().slice(0, 30),
        att: ia >= 0 ? String(r[ia] ?? "").trim().slice(0, 80) : "",
        ab: ib >= 0 ? dt(String(r[ib] ?? "")).slice(0, 30) : "",
        fe: ie >= 0 ? dt(String(r[ie] ?? "")).slice(0, 30) : "",
      })).filter((r) => r.num);
      return json(200, { rows: rows.slice(0, 1500) });
    }

    if (a === "relatorio") {
      type AddIt = { num?: unknown; u?: unknown; ts?: unknown; rj?: unknown };
      const add = Array.isArray(b.add) ? (b.add as AddIt[]).slice(0, 300) : [];
      const remove = Array.isArray(b.remove) ? (b.remove as unknown[]).map((x) => String(x)).slice(0, 300) : [];
      const fix = Array.isArray(b.fix) ? (b.fix as unknown[]).map((x) => String(x)).slice(0, 300) : [];
      const rej = Array.isArray(b.rej) ? (b.rej as unknown[]).map((x) => String(x)).slice(0, 300) : [];
      return await run((doc) => {
        const wk = weekKey();
        let added = 0, removed = 0, fixed = 0, rejected = 0;
        const now = Date.now();
        for (const it of add) {
          const num = String(it.num ?? "").trim().slice(0, 20), login = String(it.u ?? "");
          const owner = doc.users.find((x) => x.u === login);
          if (!owner || !NUM_RE.test(num)) continue;
          /* número já registrado em qualquer semana (mesmo rejeitado e refeito): não entra de novo com data nova */
          if (doc.tickets.some((t) => nk(t.num) === nk(num))) continue;
          /* usa a data de fechamento do relatório (se vier e for desta semana), para o "hoje" ficar certo */
          let ts = now, dk = dayKey();
          const given = Number(it.ts);
          if (Number.isFinite(given) && given > 0 && given <= now) {
            const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(given));
            const g = (t: string) => Number(p.find((x) => x.type === t)!.value);
            const d = new Date(g("year"), g("month") - 1, g("day"));
            d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
            if (d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate() === wk) { ts = given; dk = g("year") + "-" + g("month") + "-" + g("day"); }
          }
          const t: Ticket = { id: "t" + randomBytes(5).toString("hex"), num, u: owner.u, name: owner.name, by: "relatório", ts, at: now, dk, wk };
          if (it.rj) t.rj = now;
          doc.tickets.push(t);
          added++;
        }
        for (const id of fix) {
          const t = doc.tickets.find((x) => x.id === id);
          if (t && t.rj && !t.fixed) { t.fixed = now; fixed++; }
        }
        for (const id of rej) {
          const t = doc.tickets.find((x) => x.id === id);
          if (t && !(t.rj && !t.fixed)) { t.rj = now; delete t.fixed; rejected++; }
        }
        const byUser: Record<string, string[]> = {};
        for (const id of remove) {
          const t = doc.tickets.find((x) => x.id === id);
          if (!t) continue;
          (byUser[t.u] = byUser[t.u] || []).push(t.num);
          doc.tickets = doc.tickets.filter((x) => x.id !== id);
          removed++;
        }
        Object.keys(byUser).forEach((login) => pushEvent(doc, "auditoria", login, byUser[login]));
        return { added, removed, fixed, rejected };
      });
    }

    if (a === "usuario") {
      const op = str("op", 10);
      const login = str("u", 40).trim().toLowerCase();
      const name = str("name", 14).trim();
      const role: Role = b.role === "admin" ? "admin" : "user";
      const pw = str("p", 200);
      return await run((doc, self) => {
        const admins = doc.users.filter((x) => x.role === "admin").length;
        if (op === "criar") {
          if (!LOGIN_RE.test(login)) throw new Fail(400, "Login: 3 a 20 letras minúsculas, números, ponto, hífen ou _.");
          if (doc.users.some((x) => x.u === login)) throw new Fail(409, "Esse login já existe.");
          if (!name) throw new Fail(400, "Informe o nome.");
          if (pw.length < 6) throw new Fail(400, "A senha precisa ter ao menos 6 caracteres.");
          const used = new Set(doc.users.map((x) => x.desk));
          let desk = -1;
          for (let i = 0; i < MAX_DESKS; i++) if (!used.has(i)) { desk = i; break; }
          if (desk < 0) throw new Fail(400, "O andar já está cheio (" + MAX_DESKS + " mesas).");
          doc.users.push(mkUser(login, name, role, pw, desk));
          return true;
        }
        const u = doc.users.find((x) => x.u === login);
        if (!u) throw new Fail(404, "Usuário não encontrado.");
        if (op === "editar") {
          if (!name) throw new Fail(400, "O nome não pode ficar vazio.");
          if (u.role === "admin" && role !== "admin" && admins < 2) throw new Fail(400, "Precisa existir ao menos um administrador.");
          if (pw && pw.length < 6) throw new Fail(400, "A nova senha precisa ter ao menos 6 caracteres.");
          u.name = name;
          u.role = role;
          doc.tickets.forEach((t) => { if (t.u === u.u) t.name = name; });
          if (pw) { u.salt = randomBytes(16).toString("hex"); u.h = hashPw(pw, u.salt); u.must = true; }
          return true;
        }
        if (op === "excluir") {
          if (u.u === self.u) throw new Fail(400, "Você não pode excluir o próprio usuário.");
          if (u.role === "admin" && admins < 2) throw new Fail(400, "Precisa existir ao menos um administrador.");
          doc.users = doc.users.filter((x) => x !== u);
          return true;
        }
        throw new Fail(400, "Operação inválida.");
      });
    }

    return json(400, { error: "Ação desconhecida." });
  } catch (e) {
    if (e instanceof Fail) return json(e.status, { error: e.message });
    return json(500, { error: (e as Error).message || "Erro no servidor." });
  }
}
