import Link from "next/link";
import { ConnectWizard } from "@/components/cloud/ConnectWizard";

/** /conectar — liga este aparelho à nuvem para compartilhar os dados entre computador e tablet. */
export default function ConectarPage() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">Conectar à nuvem</h1>
        <Link href="/painel/" className="text-accent">
          Painel
        </Link>
      </div>
      <ConnectWizard />
    </main>
  );
}
