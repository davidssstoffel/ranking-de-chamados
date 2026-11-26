"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  MonitorPlay,
  Settings2,
  Medal,
  Stethoscope,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";
import { ToastProvider } from "@/components/ui/Toast";
import { cx } from "@/components/ui/styles";
import { CloudGate } from "@/components/cloud/CloudGate";
import { useCloudStatus } from "@/cloud/client";

interface NavItem {
  href: string;
  label: string;
  Icon: LucideIcon;
  /** Fase em que o módulo chega (itens futuros aparecem desativados). */
  phase?: string;
}

const NAV: NavItem[] = [
  { href: "/admin/", label: "Dashboard", Icon: LayoutDashboard },
  { href: "/admin/colaboradores/", label: "Colaboradores", Icon: Users },
  { href: "/admin/ranking/", label: "Ranking", Icon: Trophy },
  { href: "/admin/gamificacao/", label: "Gamificação", Icon: Medal },
  { href: "/admin/configuracoes/", label: "Configurações", Icon: Settings2 },
];

function normalize(p: string | null): string {
  if (!p) return "/";
  return p.endsWith("/") ? p : p + "/";
}

/**
 * Estrutura do /admin: menu lateral (tablet/computador) ou barra rolável no
 * topo (telas estreitas). As páginas do admin podem rolar — só o /painel é fixo.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const path = normalize(usePathname());
  const cloud = useCloudStatus();
  const where = !cloud.loaded
    ? "…"
    : cloud.enabled && cloud.ready && cloud.role === "admin"
      ? cloud.lastError
        ? "Nuvem sem resposta"
        : "Sincronizado com a nuvem"
      : "Dados deste aparelho";

  return (
    <ToastProvider>
      <div className="min-h-full lg:flex">
        <aside className="border-b border-border/60 bg-surface lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:flex-none lg:border-b-0 lg:border-r">
          <div className="hidden px-5 pb-2 pt-5 lg:block">
            <div className="text-lg font-semibold">Administração</div>
            <div className={"text-sm " + (cloud.lastError ? "text-alert-60" : "text-muted")}>{where}</div>
          </div>
          <nav className="flex overflow-x-auto px-2 py-2 lg:block lg:overflow-visible lg:px-3">
            {NAV.map(({ href, label, Icon, phase }) => {
              const active = path === href;
              if (phase) {
                return (
                  <span
                    key={href}
                    className="mx-0.5 flex h-11 flex-none items-center rounded-xl px-3 text-base text-muted/60 lg:mx-0"
                    title={"Disponível na " + phase}
                  >
                    <Icon className="mr-3 h-5 w-5 flex-none" aria-hidden />
                    {label}
                    <span className="ml-auto pl-2 text-xs">{phase}</span>
                  </span>
                );
              }
              return (
                <Link
                  key={href}
                  href={href}
                  className={cx(
                    "mx-0.5 flex h-11 flex-none items-center rounded-xl px-3 text-base lg:mx-0",
                    active ? "bg-accent/15 font-semibold text-accent" : "text-fg active:bg-surface-2",
                  )}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon className="mr-3 h-5 w-5 flex-none" aria-hidden />
                  {label}
                </Link>
              );
            })}
            <div className="mx-2 my-2 hidden border-t border-border/60 lg:block" />
            <Link
              href="/painel/"
              className="mx-0.5 flex h-11 flex-none items-center rounded-xl px-3 text-base text-fg active:bg-surface-2 lg:mx-0"
            >
              <MonitorPlay className="mr-3 h-5 w-5 flex-none text-accent" aria-hidden />
              Abrir painel
            </Link>
            <Link
              href="/diagnostico/"
              className="mx-0.5 flex h-11 flex-none items-center rounded-xl px-3 text-base text-muted active:bg-surface-2 lg:mx-0"
            >
              <Stethoscope className="mr-3 h-5 w-5 flex-none" aria-hidden />
              Diagnóstico
            </Link>
          </nav>
        </aside>
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-8">
          <CloudGate>{children}</CloudGate>
        </main>
      </div>
    </ToastProvider>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between">
      <div className="mr-4 min-w-0">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-base text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="mt-3 flex flex-none items-center">{actions}</div>}
    </div>
  );
}
