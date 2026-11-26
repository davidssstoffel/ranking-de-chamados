import Link from "next/link";
import { DiagnosticsReport } from "@/components/admin/DiagnosticsReport";

/** /diagnostico — abra no tablet para conferir a compatibilidade do WebView. */
export default function DiagnosticoPage() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">Diagnóstico de compatibilidade</h1>
        <Link href="/admin/" className="text-accent">
          Voltar
        </Link>
      </div>
      <p className="mt-2 text-muted">
        Testes executados agora, neste navegador. Abra esta página no tablet, dentro do Fully Kiosk Browser.
      </p>
      <DiagnosticsReport />
    </main>
  );
}
