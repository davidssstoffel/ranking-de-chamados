"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, MinusCircle, XCircle } from "lucide-react";
import { DEFAULT_TIME_ZONE } from "@/config/defaults";
import { runSyncChecks, type CompatCheck } from "@/lib/compat/detect";
import { getStorage } from "@/storage";

interface ScreenInfo {
  ua: string;
  viewport: string;
  screen: string;
  dpr: number;
}

const LEVEL_LABEL: Record<CompatCheck["level"], string> = {
  obrigatorio: "obrigatório",
  recomendado: "recomendado",
  opcional: "opcional",
};

export function DiagnosticsReport() {
  const [checks, setChecks] = useState<CompatCheck[] | null>(null);
  const [info, setInfo] = useState<ScreenInfo | null>(null);

  useEffect(() => {
    let alive = true;
    const base = runSyncChecks(DEFAULT_TIME_ZONE);
    setChecks(base);
    setInfo({
      ua: navigator.userAgent,
      viewport: window.innerWidth + " × " + window.innerHeight,
      screen: window.screen.width + " × " + window.screen.height,
      dpr: window.devicePixelRatio || 1,
    });
    getStorage()
      .then((s) => {
        if (!alive) return;
        setChecks(
          base.concat([
            {
              id: "idb-open",
              label: "IndexedDB abre e grava (teste real)",
              ok: s.status.kind === "indexeddb",
              level: "obrigatorio",
              impact: s.status.warning || "Dados permanentes neste aparelho.",
            },
            {
              id: "idb-blob",
              label: "Blobs no armazenamento (teste real)",
              ok: s.status.supportsBlobs,
              level: "recomendado",
              impact: "Avatares dos colaboradores.",
            },
          ]),
        );
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (!checks || !info) return <p className="mt-6 text-muted">Executando testes…</p>;

  const failedRequired = checks.filter((c) => !c.ok && c.level === "obrigatorio").length;

  return (
    <div className="mt-6">
      <div
        className={
          "rounded-card p-5 text-lg font-medium " +
          (failedRequired === 0 ? "bg-ok/15 text-ok" : "bg-alert-15/15 text-alert-15")
        }
      >
        {failedRequired === 0
          ? "Este navegador atende aos requisitos obrigatórios."
          : failedRequired + " requisito(s) obrigatório(s) não atendido(s). Veja abaixo."}
      </div>

      <section className="card mt-6 p-6">
        <h2 className="text-xl font-semibold">Aparelho</h2>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-base">
          <dt className="text-muted">Área visível</dt>
          <dd>{info.viewport} px (alvo: 1280 × 800)</dd>
          <dt className="text-muted">Tela</dt>
          <dd>{info.screen} px · densidade {info.dpr}</dd>
          <dt className="text-muted">User-Agent</dt>
          <dd className="break-all text-sm">{info.ua}</dd>
        </dl>
      </section>

      <section className="card mt-6 p-6">
        <h2 className="text-xl font-semibold">Recursos</h2>
        <ul className="mt-3 divide-y divide-border/50">
          {checks.map((c) => (
            <li key={c.id} className="flex items-start py-2.5">
              {c.ok ? (
                <CheckCircle2 className="mr-3 mt-0.5 h-5 w-5 flex-none text-ok" aria-label="ok" />
              ) : c.level === "opcional" ? (
                <MinusCircle className="mr-3 mt-0.5 h-5 w-5 flex-none text-muted" aria-label="ausente" />
              ) : (
                <XCircle className="mr-3 mt-0.5 h-5 w-5 flex-none text-alert-15" aria-label="falhou" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between">
                  <span className="font-medium">{c.label}</span>
                  <span className="text-sm text-muted">{LEVEL_LABEL[c.level]}</span>
                </div>
                {!c.ok && <div className="text-sm text-muted">{c.impact}</div>}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
