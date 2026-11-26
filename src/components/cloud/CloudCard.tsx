"use client";

import { useState } from "react";
import { Cloud, CloudOff, LogOut, MonitorPlay, RefreshCw, TabletSmartphone, TriangleAlert } from "lucide-react";
import { PairApprove } from "./PairApprove";
import { cloudBecomeDisplay, cloudLogout, syncCloudNow, useCloudStatus } from "@/cloud/client";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { useNowBucket } from "@/lib/time/useNow";

function ago(ms: number | null, now: number): string {
  if (!ms) return "ainda não";
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return "agora há pouco";
  const m = Math.round(s / 60);
  if (m < 60) return "há " + m + " min";
  return "há " + Math.round(m / 60) + " h";
}

/** Situação da nuvem no dashboard da administração. */
export function CloudCard() {
  const s = useCloudStatus();
  const now = useNowBucket(30000);
  const toast = useToast();
  const [confirm, setConfirm] = useState<"sair" | "exibicao" | null>(null);
  const [pairing, setPairing] = useState(false);

  if (!s.loaded) return null;

  if (!s.enabled) {
    return (
      <section className="rounded-2xl border border-border/60 bg-surface p-5">
        <div className="flex items-center text-lg font-semibold">
          <CloudOff className="mr-2 h-5 w-5 text-muted" aria-hidden />
          Dados só neste aparelho
        </div>
        <p className="mt-1 text-base text-muted">
          Cada navegador tem o seu próprio banco: o que você altera aqui não aparece no tablet. Para os aparelhos
          compartilharem os dados, ative a nuvem na Vercel (veja docs/NUVEM.md).
        </p>
      </section>
    );
  }

  if (!s.ready) {
    return (
      <section className="rounded-2xl border border-alert-60/50 bg-surface p-5">
        <div className="flex items-center text-lg font-semibold">
          <TriangleAlert className="mr-2 h-5 w-5 text-alert-60" aria-hidden />
          Nuvem incompleta
        </div>
        <p className="mt-1 text-base text-muted">Falta configurar na Vercel:</p>
        <ul className="mt-1 list-disc pl-6 text-base">
          {s.missing.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-muted">Depois de configurar, faça um novo deploy (Redeploy).</p>
      </section>
    );
  }

  const sync = async () => {
    try {
      const r = await syncCloudNow({ force: true });
      if (r) toast("success", r.pushed ? "Alterações enviadas para a nuvem." : "Tudo em dia com a nuvem.");
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Falha ao sincronizar.");
    }
  };

  const failing = !!s.lastError;
  return (
    <section className={"rounded-2xl border bg-surface p-5 " + (failing ? "border-alert-60/50" : "border-border/60")}>
      <div className="flex flex-wrap items-center">
        <div className="mr-4 min-w-0 flex-1">
          <div className="flex items-center text-lg font-semibold">
            {failing ? (
              <TriangleAlert className="mr-2 h-5 w-5 text-alert-60" aria-hidden />
            ) : (
              <Cloud className="mr-2 h-5 w-5 text-accent" aria-hidden />
            )}
            {failing ? "Nuvem sem resposta" : "Sincronizado com a nuvem"}
          </div>
          <p className="mt-1 text-base text-muted">
            {failing ? s.lastError + " As alterações ficam guardadas aqui e sobem quando a conexão voltar. " : ""}
            Última sincronização: {s.syncing ? "agora…" : ago(s.lastSyncAt, now || Date.now())}.{" "}
            {s.realtime
              ? "Tempo real ativo: os outros aparelhos recebem em ~15 segundos."
              : "Os outros aparelhos recebem em até ~3 minutos (ative o Redis para tempo real — veja docs/NUVEM.md)."}
          </p>
          {s.lastResult && s.lastResult.missingImages > 0 && (
            <p className="mt-1 text-sm text-alert-60">{s.lastResult.missingImages} imagem(ns) ainda não baixaram; nova tentativa em breve.</p>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center">
          <Button variant="primary" className="mr-2" onClick={() => setPairing(true)} icon={<TabletSmartphone className="h-5 w-5" aria-hidden />}>
            Conectar um tablet
          </Button>
          <Button onClick={sync} disabled={s.syncing} icon={<RefreshCw className={"h-5 w-5" + (s.syncing ? " animate-spin" : "")} aria-hidden />}>
            Sincronizar agora
          </Button>
          <Button className="ml-2" variant="ghost" onClick={() => setConfirm("exibicao")} icon={<MonitorPlay className="h-5 w-5" aria-hidden />}>
            Só exibição
          </Button>
          <Button className="ml-2" variant="ghost" onClick={() => setConfirm("sair")} icon={<LogOut className="h-5 w-5" aria-hidden />}>
            Desconectar
          </Button>
        </div>
      </div>
      <PairApprove
        open={pairing}
        onClose={() => setPairing(false)}
        onApproved={(role) => {
          setPairing(false);
          toast("success", role === "admin" ? "Aprovado! O tablet vai enviar os dados dele em alguns segundos." : "Aprovado! O tablet passa a receber as alterações.");
        }}
      />
      {confirm && (
        <ConfirmDialog
          open
          title={confirm === "sair" ? "Desconectar este aparelho?" : "Deixar este aparelho só como exibição?"}
          message={
            confirm === "sair"
              ? "Os dados continuam aqui, mas deixam de ser atualizados pela nuvem. Para voltar, use a senha de novo."
              : "Use no tablet do painel: ele continua recebendo as alterações, mas a administração passa a pedir a senha."
          }
          confirmLabel={confirm === "sair" ? "Desconectar" : "Só exibição"}
          danger={confirm === "sair"}
          onCancel={() => setConfirm(null)}
          onConfirm={async () => {
            const c = confirm;
            setConfirm(null);
            try {
              if (c === "sair") await cloudLogout();
              else await cloudBecomeDisplay();
            } catch (e) {
              toast("error", e instanceof Error ? e.message : "Falhou.");
            }
          }}
        />
      )}
    </section>
  );
}
