"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Cloud, CloudOff, LoaderCircle, LogOut, MonitorPlay, Settings2, TriangleAlert } from "lucide-react";
import { cloudBecomeDisplay, cloudLogout, syncCloudNow, useCloudStatus } from "@/cloud/client";
import { exportLocal } from "@/cloud/local";
import { countRecords } from "@/cloud/state";
import { httpCloudApi, type CloudRole } from "@/cloud/sync";
import { getStorage } from "@/storage";
import { Button } from "@/components/ui/Button";
import { LoginForm } from "./LoginForm";
import { PairCode } from "./PairCode";

type Step = { k: "idle" } | { k: "choose"; local: number; remote: number } | { k: "busy" } | { k: "done"; records: number } | { k: "error"; message: string };

const LINK = "inline-flex h-11 items-center rounded-xl px-4 font-medium";

/** /conectar — liga este aparelho à nuvem (computador ou tablet). */
export function ConnectWizard() {
  const s = useCloudStatus();
  const [step, setStep] = useState<Step>({ k: "idle" });

  const run = async (mode?: "juntar" | "nuvem") => {
    setStep({ k: "busy" });
    try {
      const r = await syncCloudNow({ force: true, mode });
      setStep({ k: "done", records: r ? r.records : 0 });
    } catch (e) {
      setStep({ k: "error", message: e instanceof Error ? e.message : String(e) });
    }
  };

  /** Primeira conexão de um admin com dados aqui e lá: pergunta o que fazer. */
  const afterLogin = async (role: CloudRole) => {
    setStep({ k: "busy" });
    try {
      const { store } = await getStorage();
      if (role === "admin" && !(await store.cloudBase.get())) {
        const local = countRecords(await exportLocal(store, new Date().toISOString()));
        const got = await httpCloudApi.getState();
        const remote = got.status === 200 ? countRecords(got.state) : 0;
        if (local > 0 && remote > 0) {
          setStep({ k: "choose", local, remote });
          return;
        }
      }
    } catch {
      /* segue para a sincronização, que mostra o erro se houver */
    }
    await run();
  };

  if (!s.loaded) {
    return (
      <p className="flex items-center text-muted">
        <LoaderCircle className="mr-2 h-5 w-5 animate-spin" aria-hidden /> Verificando…
      </p>
    );
  }

  if (s.offline && !s.enabled) {
    return <Notice icon={<CloudOff className="h-6 w-6 text-alert-60" />} title="Sem conexão com o servidor" text="Verifique a internet deste aparelho e recarregue a página." />;
  }

  if (!s.enabled) {
    return (
      <Notice
        icon={<CloudOff className="h-6 w-6 text-muted" />}
        title="A nuvem não está ativada neste site"
        text="Os dados ficam só em cada aparelho. Para ativar, siga docs/NUVEM.md (criar o armazenamento Blob e as senhas na Vercel)."
      />
    );
  }

  if (!s.ready) {
    return (
      <div>
        <Notice icon={<TriangleAlert className="h-6 w-6 text-alert-60" />} title="Configuração incompleta na Vercel" text="Falta:" />
        <ul className="ml-10 mt-1 list-disc text-base">
          {s.missing.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      </div>
    );
  }

  if (step.k === "busy") {
    return (
      <p className="flex items-center text-lg">
        <LoaderCircle className="mr-3 h-6 w-6 animate-spin text-accent" aria-hidden /> Sincronizando com a nuvem…
      </p>
    );
  }

  if (step.k === "choose") {
    return (
      <div className="max-w-2xl">
        <h2 className="text-xl font-semibold">Este aparelho e a nuvem já têm dados</h2>
        <p className="mt-2 text-base text-muted">
          Aqui: {step.local} cadastro(s). Na nuvem: {step.remote} cadastro(s). O que fazer?
        </p>
        <div className="mt-4 flex flex-wrap">
          <Button variant="primary" className="mb-2 mr-3" onClick={() => run("juntar")}>
            Juntar os dois (recomendado)
          </Button>
          <Button variant="secondary" className="mb-2" onClick={() => run("nuvem")}>
            Usar só os da nuvem
          </Button>
        </div>
        <p className="mt-2 text-sm text-muted">
          “Usar só os da nuvem” apaga deste aparelho o que ainda não estava na nuvem.
        </p>
      </div>
    );
  }

  if (!s.role) {
    return (
      <div className="max-w-2xl">
        <h2 className="text-xl font-semibold">Conectar sem digitar</h2>
        <p className="mb-4 mt-1 text-base text-muted">Ideal para o tablet do painel.</p>
        <PairCode onDone={afterLogin} />
        <details className="mt-10 border-t border-border/60 pt-4">
          <summary className="cursor-pointer text-base text-muted">Ou entre com a senha / chave do tablet</summary>
          <div className="mt-4">
            <LoginForm label="Senha ou chave" onDone={afterLogin} />
          </div>
        </details>
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      {step.k === "error" ? (
        <Notice icon={<TriangleAlert className="h-6 w-6 text-alert-15" />} title="Não foi possível sincronizar" text={step.message} />
      ) : (
        <Notice
          icon={step.k === "done" ? <CheckCircle2 className="h-6 w-6 text-accent" /> : <Cloud className="h-6 w-6 text-accent" />}
          title={
            (step.k === "done" ? "Pronto! " : "") +
            (s.role === "admin" ? "Conectado como administração" : "Conectado como exibição (só recebe)")
          }
          text={
            (step.k === "done" ? step.records + " cadastro(s) sincronizado(s). " : "") +
            (s.role === "admin"
              ? "As alterações feitas aqui vão para a nuvem e aparecem nos outros aparelhos " +
                (s.realtime ? "em ~15 segundos." : "em até ~3 minutos.")
              : "Este aparelho recebe sozinho as alterações feitas na administração " + (s.realtime ? "em ~15 segundos." : "em até ~3 minutos.")) +
            (s.realtime ? " Tempo real: ATIVO." : " Tempo real: INATIVO (o Redis não está configurado no servidor).") +
            (s.lastSyncAt ? " Última sincronização: " + new Date(s.lastSyncAt).toLocaleTimeString("pt-BR") + "." : "")
          }
        />
      )}
      <div className="mt-6 flex flex-wrap">
        <Link href="/painel/" className={LINK + " mb-2 mr-3 bg-accent text-bg"}>
          <MonitorPlay className="mr-2 h-5 w-5" aria-hidden /> Abrir painel
        </Link>
        {s.role === "admin" && (
          <>
            <Link href="/admin/" className={LINK + " mb-2 mr-3 border border-border bg-surface-2"}>
              <Settings2 className="mr-2 h-5 w-5" aria-hidden /> Administração
            </Link>
            <Button className="mb-2 mr-3" onClick={() => cloudBecomeDisplay().catch(() => undefined)} icon={<MonitorPlay className="h-5 w-5" aria-hidden />}>
              Deixar este aparelho só como exibição
            </Button>
          </>
        )}
        <Button variant="ghost" className="mb-2" onClick={() => cloudLogout().then(() => setStep({ k: "idle" }))} icon={<LogOut className="h-5 w-5" aria-hidden />}>
          Desconectar
        </Button>
      </div>
      {s.role === "admin" && (
        <p className="mt-2 text-sm text-muted">
          No tablet do painel, depois da primeira sincronização, toque em “Deixar este aparelho só como exibição”.
        </p>
      )}
    </div>
  );
}

function Notice({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="flex items-start">
      <span className="mr-3 mt-0.5 flex-none" aria-hidden>
        {icon}
      </span>
      <div>
        <div className="text-xl font-semibold">{title}</div>
        <p className="mt-1 text-base text-muted">{text}</p>
      </div>
    </div>
  );
}
