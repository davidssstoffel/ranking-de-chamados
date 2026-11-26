"use client";

import { useEffect, useState } from "react";
import { Cake, Users } from "lucide-react";
import { cx } from "@/components/ui/styles";
import { CollaboratorsManager } from "./CollaboratorsManager";
import { BirthdaysOverview } from "./BirthdaysOverview";

type Tab = "lista" | "aniversarios";

function readTab(): Tab {
  try {
    return /(?:^|[?&])aba=aniversarios(?:&|$)/.test(window.location.search) ? "aniversarios" : "lista";
  } catch {
    return "lista";
  }
}

/** Colaboradores e os aniversários deles na mesma página, em duas abas. */
export function CollaboratorsPage() {
  const [tab, setTab] = useState<Tab>("lista");
  useEffect(() => setTab(readTab()), []);
  const go = (t: Tab) => {
    setTab(t);
    try {
      // Mantém o #… (usado pelos testes para simular o horário).
      window.history.replaceState(null, "", (t === "aniversarios" ? "?aba=aniversarios" : window.location.pathname) + window.location.hash);
    } catch {
      /* ignora */
    }
  };
  const btn = (t: Tab, label: string, Icon: typeof Users) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === t}
      onClick={() => go(t)}
      className={cx("mr-1 flex h-11 items-center rounded-lg px-4 text-base", tab === t ? "bg-surface font-semibold text-fg shadow" : "text-muted")}
    >
      <Icon className="mr-2 h-5 w-5" aria-hidden />
      {label}
    </button>
  );
  return (
    <>
      <div role="tablist" aria-label="Colaboradores" className="mb-5 inline-flex rounded-xl bg-surface-2 p-1">
        {btn("lista", "Colaboradores", Users)}
        {btn("aniversarios", "Aniversários", Cake)}
      </div>
      {tab === "aniversarios" ? <BirthdaysOverview /> : <CollaboratorsManager />}
    </>
  );
}
