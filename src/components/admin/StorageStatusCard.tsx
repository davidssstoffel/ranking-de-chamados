"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Database, HardDrive } from "lucide-react";
import { getStorage, type StorageStatus } from "@/storage";

function formatBytes(n: number | null): string {
  if (n === null) return "indisponível";
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
  if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + " MB";
  return (n / 1024 / 1024 / 1024).toFixed(2) + " GB";
}

/** Mostra de onde vêm os dados deste aparelho e se estão seguros. */
export function StorageStatusCard() {
  const [status, setStatus] = useState<StorageStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getStorage()
      .then((s) => alive && setStatus(s.status))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <section className="card p-6">
      <h2 className="flex items-center text-xl font-semibold">
        <Database className="mr-2 h-5 w-5 text-accent" aria-hidden />
        Armazenamento deste aparelho
      </h2>

      {error && <p className="mt-4 text-alert-15">Falha ao abrir o armazenamento: {error}</p>}
      {!status && !error && <p className="mt-4 text-muted">Verificando…</p>}

      {status && (
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-base">
          <dt className="text-muted">Mecanismo</dt>
          <dd>{status.kind === "indexeddb" ? "IndexedDB (permanente)" : "Memória (temporário)"}</dd>
          <dt className="text-muted">Persistência garantida</dt>
          <dd>
            {status.persisted === null ? "não suportado pelo navegador" : status.persisted ? "sim" : "não concedida"}
          </dd>
          <dt className="text-muted">Imagens (avatares)</dt>
          <dd>{status.supportsBlobs ? "suportado" : "não suportado"}</dd>
          <dt className="text-muted">Uso / cota</dt>
          <dd className="flex items-center">
            <HardDrive className="mr-2 h-4 w-4 text-muted" aria-hidden />
            {formatBytes(status.usageBytes)} de {formatBytes(status.quotaBytes)}
          </dd>
        </dl>
      )}

      {status?.warning && (
        <p className="mt-4 flex items-start rounded-xl bg-alert-30/15 p-3 text-alert-30">
          <AlertTriangle className="mr-2 mt-0.5 h-5 w-5 flex-none" aria-hidden />
          {status.warning}
        </p>
      )}
    </section>
  );
}
