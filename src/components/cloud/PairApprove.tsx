"use client";

import { useState } from "react";
import { pairApprove } from "@/cloud/client";
import type { CloudRole } from "@/cloud/sync";
import { Button } from "@/components/ui/Button";
import { Field, Select, TextInput } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";

/** No computador: aprova o código mostrado no tablet. */
export function PairApprove({ open, onClose, onApproved }: { open: boolean; onClose: () => void; onApproved: (role: CloudRole) => void }) {
  const [code, setCode] = useState("");
  const [role, setRole] = useState<CloudRole>("admin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const digits = code.replace(/\D/g, "");

  const approve = async () => {
    setBusy(true);
    setError(null);
    try {
      await pairApprove(digits, role);
      setCode("");
      onApproved(role);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Conectar um tablet"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" className="ml-2" disabled={digits.length !== 6 || busy} onClick={approve}>
            {busy ? "Aprovando…" : "Aprovar"}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-base text-muted">
        No tablet, abra <b>/conectar</b> (ou toque no aviso do rodapé do painel). Ele mostra um código de 6 números.
      </p>
      <Field label="Código mostrado no tablet" htmlFor="pair-code" error={error || undefined}>
        <TextInput
          id="pair-code"
          inputMode="numeric"
          autoComplete="off"
          maxLength={7}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="000 000"
          className="text-2xl tracking-widest"
          autoFocus
        />
      </Field>
      <Field
        label="O que o tablet pode fazer"
        htmlFor="pair-role"
        className="mt-4"
        hint={
          role === "admin"
            ? "Recomendado na primeira vez: os dados que já estão no tablet sobem para a nuvem. Depois, toque no tablet em “Deixar este aparelho só como exibição”."
            : "O tablet só recebe as alterações. Os dados que estiverem nele e não estiverem na nuvem serão substituídos pelos da nuvem."
        }
      >
        <Select id="pair-role" value={role} onChange={(e) => setRole(e.target.value as CloudRole)}>
          <option value="admin">Enviar os dados dele e editar (administração)</option>
          <option value="exibicao">Só exibição</option>
        </Select>
      </Field>
    </Modal>
  );
}
