/**
 * Sinal de "mudou" em tempo real (só no servidor), via Upstash Redis (REST).
 *
 * O pacote continua no Vercel Blob. O Redis guarda só a versão atual
 * (ETag + horário). Os aparelhos perguntam a versão a cada ~15 s, o que é barato
 * (1 comando). Quando ela muda, baixam o pacote sem cache, e a mudança aparece em segundos
 * (o cache do Blob sozinho pode atrasar até 60 s).
 *
 * Opcional: sem as variáveis, tudo funciona como antes (só um pouco mais lento).
 * Variáveis criadas pela integração Upstash da Vercel (qualquer um dos pares):
 *   KV_REST_API_URL + KV_REST_API_TOKEN
 *   UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
 */

const KEY = "smart-wall-calendar:versao";

/**
 * Acha as variáveis do Redis mesmo com prefixo personalizado na integração da Vercel
 * (ex.: STORAGE_KV_REST_API_URL, MEUREDIS_UPSTASH_REDIS_REST_URL).
 */
export function realtimeConfigInfo(): { url: string; token: string; urlVar: string; tokenVar: string } | null {
  const env = process.env;
  const names = Object.keys(env);
  const pairs: Array<[RegExp, string, string]> = [
    [/^(.*)KV_REST_API_URL$/, "KV_REST_API_URL", "KV_REST_API_TOKEN"],
    [/^(.*)UPSTASH_REDIS_REST_URL$/, "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"],
    [/^(.*)REDIS_REST_URL$/, "REDIS_REST_URL", "REDIS_REST_TOKEN"],
  ];
  for (const [re, urlSuffix, tokenSuffix] of pairs) {
    for (const n of names) {
      const m = re.exec(n);
      if (!m) continue;
      const tokenVar = (m[1] || "") + tokenSuffix;
      const url = env[n] || "";
      const token = env[tokenVar] || "";
      if (/^https?:\/\//.test(url) && token) return { url: url.replace(/\/+$/, ""), token, urlVar: n, tokenVar };
      void urlSuffix;
    }
  }
  return null;
}

function config(): { url: string; token: string } | null {
  return realtimeConfigInfo();
}

/** Nomes de variáveis relacionadas a Redis/KV presentes (para o diagnóstico; sem valores). */
export function realtimeEnvNames(): string[] {
  return Object.keys(process.env).filter((n) => /KV_|REDIS|UPSTASH/i.test(n)).sort();
}

export function realtimeEnabled(): boolean {
  return config() !== null;
}

async function command(args: string[]): Promise<unknown> {
  const c = config();
  if (!c) return null;
  const r = await fetch(c.url, {
    method: "POST",
    headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
  });
  if (!r.ok) throw new Error("Redis respondeu " + r.status);
  const j = (await r.json()) as { result?: unknown; error?: string };
  if (j.error) throw new Error("Redis: " + j.error);
  return j.result ?? null;
}

export interface Version {
  etag: string;
  savedAt: string;
}

export async function publishVersion(v: Version): Promise<void> {
  await command(["SET", KEY, JSON.stringify(v)]);
}

export async function readVersion(): Promise<Version | null> {
  const raw = await command(["GET", KEY]);
  if (typeof raw !== "string") return null;
  try {
    const v = JSON.parse(raw) as Version;
    return typeof v.etag === "string" ? v : null;
  } catch {
    return null;
  }
}
