"use client";

import { useState, type FormEvent } from "react";
import { KeyRound, LoaderCircle } from "lucide-react";
import { cloudLogin } from "@/cloud/client";
import type { CloudRole } from "@/cloud/sync";
import { Button } from "@/components/ui/Button";
import { Field, TextInput } from "@/components/ui/Field";

/** Campo de senha que conecta o aparelho (ADMIN_SENHA ou TABLET_CHAVE). */
export function LoginForm({
  label = "Senha",
  hint,
  submitLabel = "Conectar",
  onDone,
}: {
  label?: string;
  hint?: string;
  submitLabel?: string;
  onDone: (role: CloudRole) => void;
}) {
  const [senha, setSenha] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!senha || busy) return;
    setBusy(true);
    setError(null);
    try {
      const role = await cloudLogin(senha);
      setSenha("");
      onDone(role);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível conectar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="max-w-sm">
      <Field label={label} htmlFor="cloud-senha" error={error || undefined} hint={hint}>
        <TextInput
          id="cloud-senha"
          type="password"
          autoComplete="current-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          invalid={!!error}
          autoFocus
        />
      </Field>
      <Button
        type="submit"
        variant="primary"
        className="mt-4"
        disabled={!senha || busy}
        icon={busy ? <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden /> : <KeyRound className="h-5 w-5" aria-hidden />}
      >
        {busy ? "Conferindo…" : submitLabel}
      </Button>
    </form>
  );
}
