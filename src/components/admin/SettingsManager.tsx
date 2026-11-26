"use client";

import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import type { AppSettings } from "@/domain/types";
import { validateSettings, type FieldErrors, type SettingsDraft } from "@/domain/validation";
import { errorMessage, useSettings } from "@/hooks/useCollection";
import { applyAppearance } from "@/storage/settings";
import { now as clockNow } from "@/lib/time/clock";
import { getZonedParts } from "@/lib/time/zoned";
import { formatClock } from "@/lib/time/format-ptbr";
import { Button } from "@/components/ui/Button";
import { Field, Select, Toggle } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { cx } from "@/components/ui/styles";
import { PageHeader } from "./AdminShell";
import { StorageStatusCard } from "./StorageStatusCard";

const TIME_ZONES: [string, string][] = [
  ["America/Sao_Paulo", "Brasília / São Paulo / Belo Horizonte (UTC−3)"],
  ["America/Bahia", "Salvador (UTC−3)"],
  ["America/Fortaleza", "Fortaleza (UTC−3)"],
  ["America/Recife", "Recife (UTC−3)"],
  ["America/Belem", "Belém (UTC−3)"],
  ["America/Cuiaba", "Cuiabá (UTC−4)"],
  ["America/Manaus", "Manaus (UTC−4)"],
  ["America/Porto_Velho", "Porto Velho (UTC−4)"],
  ["America/Rio_Branco", "Rio Branco (UTC−5)"],
  ["America/Noronha", "Fernando de Noronha (UTC−2)"],
  ["UTC", "UTC"],
];

const HOURS = Array.from({ length: 24 }, (_, i) => i);

function toDraft(s: AppSettings): SettingsDraft {
  return {
    theme: s.theme,
    reducedMotion: s.reducedMotion,
    timeZone: s.timeZone,
    celebrationStartHour: String(s.celebrationStartHour),
    celebrationEndHour: String(s.celebrationEndHour),
  };
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="card mb-6 p-5">
      <h2 className="text-xl font-semibold">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function SettingsManager() {
  const { settings, error, save } = useSettings();
  const toast = useToast();
  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settings && !draft) setDraft(toDraft(settings));
  }, [settings, draft]);

  if (error) return <p className="rounded-xl bg-alert-15/15 p-3 text-alert-15">{error}</p>;
  if (!draft) return <p className="text-muted">Carregando…</p>;

  const set = (patch: Partial<SettingsDraft>) => setDraft({ ...draft, ...patch });

  // Pré-visualiza o tema na hora, sem precisar salvar.
  const preview = (patch: Partial<SettingsDraft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    applyAppearance({ theme: next.theme === "light" ? "light" : "dark", reducedMotion: next.reducedMotion });
  };

  const onSave = async () => {
    const r = validateSettings(draft, new Date(clockNow()).toISOString());
    if (!r.ok) {
      setErrors(r.errors);
      toast("error", "Verifique os campos destacados.");
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await save(r.value);
      toast("success", "Configurações salvas.");
    } catch (e) {
      toast("error", "Não foi possível salvar: " + errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  let tzPreview = "";
  try {
    tzPreview = formatClock(getZonedParts(clockNow(), draft.timeZone));
  } catch {
    tzPreview = "";
  }

  return (
    <>
      <PageHeader
        title="Configurações"
        subtitle="Valem para este aparelho."
        actions={
          <Button variant="primary" icon={<Save className="h-5 w-5" />} onClick={onSave} disabled={saving}>
            {saving ? "Salvando…" : "Salvar"}
          </Button>
        }
      />

      <div className="max-w-3xl">
        <Section title="Aparência">
          <div className="mb-4 flex">
            {(["dark", "light"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => preview({ theme: t })}
                aria-pressed={draft.theme === t}
                className={cx(
                  "mr-3 h-11 rounded-xl border px-5 text-base",
                  draft.theme === t ? "border-accent bg-accent/15 font-semibold text-accent" : "border-border text-muted",
                )}
              >
                {t === "dark" ? "Escuro" : "Claro"}
              </button>
            ))}
          </div>
          <Toggle
            checked={draft.reducedMotion}
            onChange={(v) => preview({ reducedMotion: v })}
            label="Reduzir animações e efeitos"
            description="Desliga pulsações, transições e confetes. Use se o tablet ficar lento."
          />
        </Section>

        <Section title="Data e hora" description="O ranking (semana, sexta às 23:00) e os aniversários usam este fuso, independentemente do relógio do tablet.">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Fuso horário" htmlFor="st-tz" error={errors.timeZone} hint={tzPreview ? "Agora neste fuso: " + tzPreview : undefined}>
              <Select id="st-tz" value={draft.timeZone} invalid={!!errors.timeZone} onChange={(e) => set({ timeZone: e.target.value })}>
                {TIME_ZONES.some(([v]) => v === draft.timeZone) ? null : <option value={draft.timeZone}>{draft.timeZone}</option>}
                {TIME_ZONES.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </Section>

        <Section
          title="Comemorações de aniversário"
          description="No dia do aniversário, a tela comemorativa aparece por 5 minutos em cada hora cheia dentro desta faixa. Padrão: o dia todo (0 a 23)."
        >
          <div className="grid grid-cols-2 gap-4 sm:w-2/3">
            <Field label="A partir das" htmlFor="st-cel-start" error={errors.celebrationStartHour}>
              <Select id="st-cel-start" value={draft.celebrationStartHour} onChange={(e) => set({ celebrationStartHour: e.target.value })}>
                {HOURS.map((h) => <option key={h} value={String(h)}>{h}:00</option>)}
              </Select>
            </Field>
            <Field label="Até as" htmlFor="st-cel-end" error={errors.celebrationEndHour}>
              <Select id="st-cel-end" value={draft.celebrationEndHour} onChange={(e) => set({ celebrationEndHour: e.target.value })}>
                {HOURS.map((h) => <option key={h} value={String(h)}>{h}:00</option>)}
              </Select>
            </Field>
          </div>
        </Section>

        <StorageStatusCard />
      </div>
    </>
  );
}
