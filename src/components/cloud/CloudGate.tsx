"use client";

import type { ReactNode } from "react";
import { Cloud, LoaderCircle } from "lucide-react";
import { syncCloudNow, useCloudStatus } from "@/cloud/client";
import { LoginForm } from "./LoginForm";

/**
 * Com a nuvem ativa, a administração exige a senha ADMIN_SENHA neste aparelho.
 * A proteção de verdade está no servidor (as rotas /api/nuvem recusam
 * gravações sem a sessão de administração); esta tela só evita que alguém
 * edite dados no tablet que nunca chegariam aos outros aparelhos.
 *
 * Sem internet, a administração continua funcionando com os dados locais.
 */
export function CloudGate({ children }: { children: ReactNode }) {
  const s = useCloudStatus();

  if (!s.loaded) {
    return (
      <div className="flex items-center py-16 text-muted">
        <LoaderCircle className="mr-3 h-6 w-6 animate-spin" aria-hidden />
        Carregando…
      </div>
    );
  }

  if (s.enabled && s.ready && s.role !== "admin" && !s.offline) {
    return (
      <div className="max-w-xl py-6">
        <Cloud className="mb-4 h-10 w-10 text-accent" aria-hidden />
        <h1 className="text-3xl font-semibold tracking-tight">Entrar na administração</h1>
        <p className="mb-6 mt-2 text-base text-muted">
          Os dados ficam guardados na nuvem e aparecem em todos os aparelhos conectados.
          {s.role === "exibicao" ? " Este aparelho está no modo só exibição." : ""} Para alterar, digite a senha de administração.
        </p>
        <LoginForm
          label="Senha de administração"
          submitLabel="Entrar"
          onDone={() => {
            syncCloudNow({ force: true }).catch(() => undefined);
          }}
        />
      </div>
    );
  }

  return <>{children}</>;
}
