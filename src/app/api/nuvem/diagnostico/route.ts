/**
 * GET /api/nuvem/diagnostico/ (só administração) — testa cada operação do
 * Vercel Blob e mostra onde falha. Não mostra tokens nem dados.
 */
import { json, sessionRole } from "@/server/session";
import { readVersion, realtimeConfigInfo, realtimeEnvNames } from "@/server/realtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Step = { etapa: string; ok: boolean; detalhe: string; ms: number };

function describe(e: unknown): string {
  if (e instanceof Error) return e.name + ": " + e.message;
  return String(e);
}

export async function GET(req: Request): Promise<Response> {
  if (sessionRole(req) !== "admin") return json(401, { error: "Entre no /admin com a senha de administração e abra esta página de novo." });
  const blob = await import("@vercel/blob");
  const steps: Step[] = [];
  const run = async <T,>(etapa: string, fn: () => Promise<T>, show: (r: T) => string): Promise<T | undefined> => {
    const t = Date.now();
    try {
      const r = await fn();
      steps.push({ etapa, ok: true, detalhe: show(r), ms: Date.now() - t });
      return r;
    } catch (e) {
      steps.push({ etapa, ok: false, detalhe: describe(e), ms: Date.now() - t });
      return undefined;
    }
  };

  const env = {
    BLOB_STORE_ID: process.env.BLOB_STORE_ID ? "definido (" + process.env.BLOB_STORE_ID.slice(0, 10) + "…)" : "ausente",
    BLOB_READ_WRITE_TOKEN: process.env.BLOB_READ_WRITE_TOKEN ? "definido" : "ausente",
    VERCEL_OIDC_TOKEN: process.env.VERCEL_OIDC_TOKEN ? "definido" : "ausente (normal: vem pela requisição)",
    VERCEL_ENV: process.env.VERCEL_ENV || "",
  };

  const path = "nuvem/diagnostico/teste.txt";
  const put = await run("1. gravar arquivo de teste (put)", () =>
    blob.put(path, "teste " + new Date().toISOString(), { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "text/plain" }),
    (r) => "url=" + r.url + " etag=" + r.etag,
  );
  await run("2. metadados pelo caminho (head pathname)", () => blob.head(path), (r) => "url=" + r.url + " etag=" + r.etag);
  if (put) await run("3. metadados pela URL (head url)", () => blob.head(put.url), (r) => "etag=" + r.etag);
  const readGet = async (target: string, useCache: boolean) => {
    const r = await blob.get(target, { access: "private", useCache });
    if (!r) return "null (não encontrado)";
    if (r.statusCode === 304) return "304";
    const text = await new Response(r.stream).text();
    return "200 etag=" + r.blob.etag + " conteúdo=" + text.slice(0, 40);
  };
  await run("4. ler pelo caminho, com cache (get)", () => readGet(path, true), (s) => s);
  await run("5. ler pelo caminho, sem cache (get)", () => readGet(path, false), (s) => s);
  if (put) await run("6. ler pela URL, sem cache (get)", () => readGet(put.url, false), (s) => s);
  await run("7. ler pacote de dados (get estado.json)", () => readGet("nuvem/estado.json", false), (s) => s.slice(0, 80));
  await run("7b. ETag do pacote pela API (head estado.json)", () => blob.head("nuvem/estado.json"), (r) => "etag=" + r.etag + " (deve ser igual ao da etapa 7, sem o W/)");
  await run("8. listar arquivos (list)", () => blob.list({ prefix: "nuvem/", limit: 20 }), (r) => r.blobs.map((b) => b.pathname + " " + b.size + "B").join(" | ") || "(vazio)");
  if (put) await run("9. apagar arquivo de teste (del)", () => blob.del(put.url), () => "ok");

  // Tempo real (Redis)
  const rc = realtimeConfigInfo();
  const tempoReal: Record<string, unknown> = {
    ativo: !!rc,
    variaveisEncontradas: realtimeEnvNames(),
    usando: rc ? rc.urlVar + " + " + rc.tokenVar : "nenhuma (crie o Redis em Storage → Upstash e faça Redeploy)",
  };
  if (rc) {
    const t = Date.now();
    try {
      const v = await readVersion();
      tempoReal.leitura = "ok em " + (Date.now() - t) + " ms";
      tempoReal.versaoAtual = v ? v.savedAt : "ainda nenhuma (salve algo no /admin)";
    } catch (e) {
      tempoReal.leitura = "FALHOU: " + describe(e);
    }
  }
  return json(200, { ambiente: env, tempoReal, etapas: steps });
}
