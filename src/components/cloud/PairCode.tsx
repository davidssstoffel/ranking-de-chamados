"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { pairCheck, pairStart, type PairTicket } from "@/cloud/client";
import type { CloudRole } from "@/cloud/sync";
import { Button } from "@/components/ui/Button";

const CHECK_EVERY_MS = 4000;

/**
 * No tablet: mostra um código de 6 números e espera o computador aprovar.
 * Nada é digitado no tablet (útil quando o Fully Kiosk esconde o teclado).
 */
export function PairCode({ onDone }: { onDone: (role: CloudRole) => void }) {
  const [ticket, setTicket] = useState<PairTicket | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  const generate = () => {
    setError(null);
    setExpired(false);
    setTicket(null);
    pairStart()
      .then(setTicket)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };

  useEffect(generate, []);

  useEffect(() => {
    if (!ticket) return;
    let alive = true;
    let busy = false;
    const timer = setInterval(() => {
      if (!alive || busy) return;
      if (Date.now() > ticket.expiraEm) {
        setExpired(true);
        clearInterval(timer);
        return;
      }
      busy = true;
      pairCheck(ticket.bilhete)
        .then((role) => {
          // Sem checar `alive`: ao conectar, esta tela some (a página muda de etapa),
          // mas a página ainda precisa saber que deu certo.
          if (role) {
            clearInterval(timer);
            doneRef.current(role);
          }
        })
        .catch((e: unknown) => {
          if (!alive) return;
          setError(e instanceof Error ? e.message : String(e));
          clearInterval(timer);
        })
        .then(() => {
          busy = false;
        });
    }, CHECK_EVERY_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [ticket]);

  if (error || expired) {
    return (
      <div>
        <p className="text-base text-alert-60">{error || "O código expirou."}</p>
        <Button className="mt-3" onClick={generate} icon={<RefreshCw className="h-5 w-5" aria-hidden />}>
          Gerar novo código
        </Button>
      </div>
    );
  }

  if (!ticket) {
    return (
      <p className="flex items-center text-muted">
        <LoaderCircle className="mr-2 h-5 w-5 animate-spin" aria-hidden /> Gerando código…
      </p>
    );
  }

  return (
    <div>
      <div className="inline-block rounded-2xl border border-accent/50 bg-accent/10 px-8 py-4 text-6xl font-semibold tracking-widest tabular-nums text-accent" data-codigo={ticket.codigo}>
        {ticket.codigo.slice(0, 3)} {ticket.codigo.slice(3)}
      </div>
      <ol className="mt-4 list-decimal pl-6 text-base leading-relaxed">
        <li>
          No computador, abra <b>/admin</b> (com a senha de administração).
        </li>
        <li>
          No Dashboard, toque em <b>Conectar um tablet</b> e digite este código.
        </li>
        <li>Pronto: esta tela continua sozinha em alguns segundos.</li>
      </ol>
      <p className="mt-3 flex items-center text-sm text-muted">
        <LoaderCircle className="mr-2 h-4 w-4 animate-spin" aria-hidden /> Aguardando a aprovação… (o código vale 10 minutos)
      </p>
    </div>
  );
}
