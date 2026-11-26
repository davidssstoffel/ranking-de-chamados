import Link from "next/link";
import { MonitorPlay, Settings2, Stethoscope } from "lucide-react";
import { APP_NAME } from "@/config/defaults";

const LINKS = [
  { href: "/painel/", title: "Painel", desc: "Ranking de chamados na tela de parede (modo quiosque).", Icon: MonitorPlay },
  { href: "/admin/", title: "Administração", desc: "Cadastros e configurações deste aparelho.", Icon: Settings2 },
  { href: "/diagnostico/", title: "Diagnóstico", desc: "Compatibilidade do navegador/WebView.", Icon: Stethoscope },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-full max-w-3xl flex-col justify-center px-8 py-12">
      <h1 className="text-4xl font-semibold tracking-tight">{APP_NAME}</h1>
      <p className="mt-2 text-lg text-muted">Escolha uma área.</p>
      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {LINKS.map(({ href, title, desc, Icon }) => (
          <Link key={href} href={href} className="card block p-6 transition-colors active:bg-surface-2">
            <Icon className="h-8 w-8 text-accent" aria-hidden />
            <div className="mt-4 text-xl font-semibold">{title}</div>
            <div className="mt-1 text-sm text-muted">{desc}</div>
          </Link>
        ))}
      </div>
    </main>
  );
}
