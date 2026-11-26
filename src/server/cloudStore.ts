/**
 * Onde o pacote e as imagens ficam guardados (só no servidor).
 *  - Produção: Vercel Blob em modo PRIVADO (acesso só pelas rotas /api/nuvem).
 *  - Desenvolvimento/testes: uma pasta local (NUVEM_DEV_DIR), mesmo comportamento.
 *
 * Gravação do pacote é condicional ao ETag (`ifMatch`): se outro aparelho
 * gravou antes, a gravação é recusada (PreconditionFailed) e o cliente junta
 * as alterações e tenta de novo — nada é sobrescrito às cegas.
 *
 * Leituras usam o cache da Vercel (não contam na cota do plano gratuito);
 * depois de uma gravação, o cache se atualiza em até ~60 s.
 */

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

export const STATE_PATH = "nuvem/estado.json";
export const avatarPath = (id: string, part: number) => "nuvem/avatares/" + id + "/" + part;

/**
 * A Vercel entrega arquivos compactados com ETag "fraco" (W/"abc"), mas a
 * gravação condicional (ifMatch) só aceita o ETag "forte" ("abc").
 * Sempre guardamos e comparamos a forma forte.
 */
export function strongEtag(etag: string): string {
  return etag.replace(/^W\//i, "");
}

export class PreconditionFailed extends Error {
  constructor() {
    super("O pacote foi alterado por outro aparelho.");
    this.name = "PreconditionFailed";
  }
}

export type ReadResult = { status: 304; etag: string } | { status: 200; etag: string; body: Uint8Array } | null;

export interface CloudStore {
  read(pathname: string, opt?: { ifNoneMatch?: string; fresh?: boolean }): Promise<ReadResult>;
  /** `ifMatch`: ETag esperado; null = só grava se ainda não existir. undefined = sobrescreve. */
  write(pathname: string, body: Uint8Array, contentType: string, ifMatch?: string | null): Promise<{ etag: string }>;
  remove(pathnames: string[]): Promise<void>;
}

async function streamToBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

class BlobStore implements CloudStore {
  async read(pathname: string, opt: { ifNoneMatch?: string; fresh?: boolean } = {}): Promise<ReadResult> {
    const { get, head, BlobNotFoundError } = await import("@vercel/blob");
    const attempt = async (useCache: boolean): Promise<ReadResult> => {
      const r = await get(pathname, { access: "private", useCache, ifNoneMatch: opt.ifNoneMatch });
      if (!r) return null;
      if (r.statusCode === 304) return { status: 304, etag: strongEtag(r.blob.etag) };
      return { status: 200, etag: strongEtag(r.blob.etag), body: await streamToBytes(r.stream) };
    };
    try {
      return await attempt(!opt.fresh);
    } catch (e) {
      if (e instanceof BlobNotFoundError) return null;
      // O armazenamento privado pode responder erro 500 (em vez de 404) para um
      // arquivo que ainda não existe — por exemplo, antes do primeiro envio.
      // Confirma pela API de metadados, que responde "não encontrado" de forma confiável.
      console.error("[nuvem] leitura de " + pathname + " falhou:", e);
      try {
        await head(pathname);
      } catch (h) {
        if (h instanceof BlobNotFoundError) return null;
        console.error("[nuvem] consulta de metadados falhou:", h);
        throw new Error(
          "o armazenamento Blob recusou o acesso (" + (h instanceof Error ? h.message : String(h)) + "). Confira se o Blob store está conectado a este projeto no ambiente Production.",
        );
      }
      // O arquivo existe: tenta uma vez sem o cache.
      return await attempt(false);
    }
  }

  async write(pathname: string, body: Uint8Array, contentType: string, ifMatch?: string | null): Promise<{ etag: string }> {
    const { put, BlobPreconditionFailedError, BlobError } = await import("@vercel/blob");
    try {
      const r = await put(pathname, Buffer.from(body), {
        access: "private",
        contentType,
        addRandomSuffix: false,
        ...(ifMatch ? { ifMatch: strongEtag(ifMatch) } : ifMatch === null ? { allowOverwrite: false } : { allowOverwrite: true }),
      });
      return { etag: strongEtag(r.etag) };
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError) throw new PreconditionFailed();
      // Primeira gravação concorrente: "já existe".
      if (ifMatch === null && e instanceof BlobError && /exist/i.test(e.message)) throw new PreconditionFailed();
      throw e;
    }
  }

  async remove(pathnames: string[]): Promise<void> {
    if (!pathnames.length) return;
    const { del } = await import("@vercel/blob");
    await del(pathnames);
  }
}

/** Pasta local com a mesma semântica (ETag = hash do conteúdo). */
class DevFileStore implements CloudStore {
  constructor(private readonly dir: string) {}

  private file(pathname: string): string {
    const safe = pathname.replace(/[^a-zA-Z0-9/._-]/g, "_");
    return path.join(this.dir, safe);
  }

  private etag(body: Uint8Array): string {
    return '"' + createHash("sha1").update(body).digest("hex") + '"';
  }

  async read(pathname: string, opt: { ifNoneMatch?: string } = {}): Promise<ReadResult> {
    let body: Uint8Array;
    try {
      body = new Uint8Array(await fs.readFile(this.file(pathname)));
    } catch {
      return null;
    }
    const etag = this.etag(body);
    if (opt.ifNoneMatch && opt.ifNoneMatch === etag) return { status: 304, etag };
    return { status: 200, etag, body };
  }

  async write(pathname: string, body: Uint8Array, _ct: string, ifMatch?: string | null): Promise<{ etag: string }> {
    const current = await this.read(pathname);
    if (ifMatch === null && current) throw new PreconditionFailed();
    if (ifMatch && (!current || current.etag !== ifMatch)) throw new PreconditionFailed();
    const f = this.file(pathname);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(f, body);
    return { etag: this.etag(body) };
  }

  async remove(pathnames: string[]): Promise<void> {
    for (const p of pathnames) await fs.rm(this.file(p), { force: true });
  }
}

let cached: CloudStore | null = null;
export function getCloudStore(): CloudStore {
  if (!cached) cached = process.env.NUVEM_DEV_DIR ? new DevFileStore(process.env.NUVEM_DEV_DIR) : new BlobStore();
  return cached;
}
