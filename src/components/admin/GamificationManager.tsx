"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Award, CalendarOff, Plus, RotateCcw, Trash2, Undo2 } from "lucide-react";
import type {
  Absence,
  AchievementDef,
  GamificationAudit,
  GamificationSettings,
  RankingEntry,
  RankingParticipant,
  Rarity,
} from "@/domain/types";
import {
  BUILTIN_CATALOG,
  PARAM_LABEL,
  RARITY_COLOR,
  RARITY_LABEL,
  RARITY_ORDER,
  RULE_TEMPLATES,
  createDefaultGamificationSettings,
  effectiveCatalog,
} from "@/config/gamification";
import { computeGamification } from "@/engines/gamification";
import { errorMessage } from "@/hooks/useCollection";
import { now as clockNow } from "@/lib/time/clock";
import { addDays, parseDateKey } from "@/lib/time/zoned";
import { createId } from "@/lib/utils/id";
import { getStorage } from "@/storage";
import { notifyDataChanged, onDataChanged } from "@/storage/events";
import { loadSettings } from "@/storage/settings";
import { Button } from "@/components/ui/Button";
import { Field, Select, TextArea, TextInput, Toggle } from "@/components/ui/Field";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { cx } from "@/components/ui/styles";
import { AchievementIcon } from "@/components/gamification/AchievementIcon";
import { PageHeader } from "./AdminShell";

interface State {
  settings: GamificationSettings;
  participants: RankingParticipant[];
  entries: RankingEntry[];
  absences: Absence[];
  audit: GamificationAudit[];
  timeZone: string;
}

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const REASON_LABEL: Record<Absence["reason"], string> = { ferias: "Férias", folga: "Folga", afastamento: "Afastamento", outro: "Outro" };
const ACTION_LABEL: Record<GamificationAudit["action"], string> = {
  revogar: "Revogou",
  conceder: "Concedeu",
  reprocessar: "Reprocessou",
  configurar: "Configurou",
  desfazer: "Desfez",
};

function br(key: string): string {
  const d = parseDateKey(key);
  return String(d.day).padStart(2, "0") + "/" + String(d.month).padStart(2, "0") + "/" + d.year;
}

function Section({ title, children, icon }: { title: string; children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <section className="mt-6 rounded-card border border-border/60 bg-surface p-5">
      <h2 className="mb-3 flex items-center text-xl font-semibold">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

export function GamificationManager() {
  const toast = useToast();
  const [st, setSt] = useState<State | null>(null);
  const [editing, setEditing] = useState<AchievementDef | null>(null);
  const [creating, setCreating] = useState(false);
  const [absenceDraft, setAbsenceDraft] = useState<Partial<Absence> | null>(null);
  const [revoking, setRevoking] = useState<{ key: string; label: string; participantId: string; achievementId: string } | null>(null);
  const [granting, setGranting] = useState<{ participantId: string; achievementId: string; reason: string } | null>(null);
  const [reason, setReason] = useState("");
  const [holiday, setHoliday] = useState("");
  const [filterPid, setFilterPid] = useState("");
  const [reprocessWeek, setReprocessWeek] = useState("");
  const [confirmDeleteCustom, setConfirmDeleteCustom] = useState<AchievementDef | null>(null);

  const reload = useCallback(async () => {
    try {
      const { store } = await getStorage();
      const iso = new Date(clockNow()).toISOString();
      const [settings, participants, entries, absences, audit, app] = await Promise.all([
        store.gamificationSettings.get(),
        store.rankingParticipants.list(),
        store.rankingEntries.list(),
        store.absences.list(),
        store.gamificationAudit.list(),
        loadSettings(store, iso),
      ]);
      setSt({
        settings: settings ?? createDefaultGamificationSettings(iso),
        participants: participants.sort((a, b) => a.sortOrder - b.sortOrder),
        entries,
        absences: absences.sort((a, b) => (a.from < b.from ? 1 : -1)),
        audit: audit.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
        timeZone: app.timeZone,
      });
    } catch (e) {
      toast("error", errorMessage(e));
    }
  }, [toast]);

  useEffect(() => {
    reload();
    return onDataChanged(reload);
  }, [reload]);

  const result = useMemo(() => {
    if (!st) return null;
    return computeGamification({
      participants: st.participants,
      entries: st.entries,
      settings: st.settings,
      absences: st.absences,
      audit: st.audit,
      now: clockNow(),
      timeZone: st.timeZone,
    });
  }, [st]);

  if (!st || !result) return <p className="text-muted">Carregando…</p>;
  const tz = st.timeZone;
  const nameOf = (id?: string) => (id ? st.participants.find((p) => p.id === id)?.name || "(removido)" : "—");
  const catalogAll = effectiveCatalog(st.settings);
  const defOf = (id?: string) => catalogAll.find((d) => d.id === id);

  // ----------------------------------------------------------------- gravação
  const audit = async (a: Omit<GamificationAudit, "id" | "createdAt" | "updatedAt">) => {
    const { store } = await getStorage();
    await store.gamificationAudit.create(a as never);
  };

  const saveSettings = async (patch: Partial<GamificationSettings>, what: string) => {
    try {
      const { store } = await getStorage();
      await store.gamificationSettings.save({ ...st.settings, ...patch, updatedAt: new Date(clockNow()).toISOString() });
      await audit({ action: "configurar", reason: what });
      notifyDataChanged();
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  const saveDef = async (d: AchievementDef) => {
    if (!d.name.trim() || !d.icon.trim()) {
      toast("error", "Preencha o nome e o ícone.");
      return;
    }
    const builtin = BUILTIN_CATALOG.find((b) => b.id === d.id);
    if (builtin) {
      const overrides = { ...st.settings.overrides, [d.id]: { name: d.name, icon: d.icon, description: d.description, rarity: d.rarity, enabled: d.enabled, rule: d.rule } };
      await saveSettings({ overrides }, "Editou a conquista " + d.name);
    } else {
      const exists = st.settings.custom.some((c) => c.id === d.id);
      const custom = exists ? st.settings.custom.map((c) => (c.id === d.id ? d : c)) : st.settings.custom.concat(d);
      await saveSettings({ custom }, (exists ? "Editou" : "Criou") + " a conquista " + d.name);
    }
    setEditing(null);
    setCreating(false);
    toast("success", "Conquista salva.");
  };

  const toggleDef = (d: AchievementDef, enabled: boolean) => saveDef({ ...d, enabled });

  const deleteCustom = async (d: AchievementDef) => {
    await saveSettings({ custom: st.settings.custom.filter((c) => c.id !== d.id) }, "Apagou a conquista " + d.name);
    toast("success", "Conquista apagada.");
  };

  const saveAbsence = async () => {
    const a = absenceDraft;
    if (!a || !a.participantId || !a.from || !a.to || a.to < a.from) {
      toast("error", "Escolha a pessoa e um período válido.");
      return;
    }
    try {
      const { store } = await getStorage();
      if (a.id) await store.absences.update(a.id, a as never);
      else await store.absences.create({ participantId: a.participantId, from: a.from, to: a.to, reason: a.reason || "ferias", note: a.note || "" } as never);
      await audit({ action: "configurar", participantId: a.participantId, reason: "Ausência (" + REASON_LABEL[a.reason || "ferias"] + ") " + br(a.from) + " a " + br(a.to) });
      notifyDataChanged();
      setAbsenceDraft(null);
      toast("success", "Ausência salva.");
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  const removeAbsence = async (a: Absence) => {
    const { store } = await getStorage();
    await store.absences.remove(a.id);
    await audit({ action: "configurar", participantId: a.participantId, reason: "Removeu ausência " + br(a.from) + " a " + br(a.to) });
    notifyDataChanged();
  };

  const doRevoke = async () => {
    if (!revoking) return;
    if (!reason.trim()) {
      toast("error", "Escreva o motivo (fica no registro de auditoria).");
      return;
    }
    await audit({ action: "revogar", targetKey: revoking.key, participantId: revoking.participantId, achievementId: revoking.achievementId, reason: reason.trim() });
    notifyDataChanged();
    setRevoking(null);
    setReason("");
    toast("success", "Conquista revogada (registrado na auditoria).");
  };

  const doGrant = async () => {
    if (!granting || !granting.participantId || !granting.achievementId || !granting.reason.trim()) {
      toast("error", "Escolha a pessoa, a conquista e escreva o motivo.");
      return;
    }
    await audit({ action: "conceder", participantId: granting.participantId, achievementId: granting.achievementId, reason: granting.reason.trim() });
    notifyDataChanged();
    setGranting(null);
    toast("success", "Conquista concedida (registrado na auditoria).");
  };

  const undo = async (a: GamificationAudit) => {
    await audit({ action: "desfazer", targetKey: a.id, participantId: a.participantId, achievementId: a.achievementId, reason: "Desfez: " + ACTION_LABEL[a.action].toLowerCase() + " " + (defOf(a.achievementId)?.name || "") });
    notifyDataChanged();
    toast("success", "Desfeito.");
  };

  const reprocess = async () => {
    if (!reprocessWeek) return;
    // O cálculo é derivado dos chamados: reprocessar = recalcular do zero (idempotente).
    const fresh = computeGamification({ participants: st.participants, entries: st.entries, settings: st.settings, absences: st.absences, audit: st.audit, now: clockNow(), timeZone: tz });
    const w = fresh.weeks.find((x) => x.weekKey === reprocessWeek);
    const n = fresh.occurrences.filter((o) => o.weekKey === reprocessWeek).length;
    const msg = "Semana de " + br(reprocessWeek) + ": " + (w ? (w.championId ? "campeão " + nameOf(w.championId) : "sem campeão") : "ainda não apurada") + ", " + n + " conquistas.";
    await audit({ action: "reprocessar", weekKey: reprocessWeek, reason: msg });
    notifyDataChanged();
    toast("success", msg);
  };

  const undoneIds = new Set(st.audit.filter((a) => a.action === "desfazer").map((a) => a.targetKey));
  const occ = result.occurrences
    .filter((o) => !filterPid || o.participantId === filterPid)
    .slice()
    .reverse()
    .slice(0, 80);
  const weekKeys = Array.from(new Set(st.entries.map((e) => e.weekKey).concat(result.weeks.map((w) => w.weekKey)))).sort().reverse();
  const s = st.settings;

  return (
    <div>
      <PageHeader title="Gamificação" subtitle="Emblemas diários, medalhas e níveis do ranking de chamados. Nada aqui altera a pontuação." />

      {/* Expediente */}
      <Section title="Expediente e dias úteis" icon={<CalendarOff className="mr-2 h-5 w-5 text-accent" aria-hidden />}>
        <div className="flex flex-wrap items-end">
          <div className="mb-3 mr-6">
            <div className="mb-1 text-sm font-semibold">Dias úteis</div>
            <div className="flex">
              {WEEKDAYS.map((w, i) => {
                const on = s.workdays.indexOf(i) >= 0;
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => saveSettings({ workdays: on ? s.workdays.filter((x) => x !== i) : s.workdays.concat(i).sort() }, "Dias úteis")}
                    className={cx("mr-1 h-11 w-12 rounded-xl border text-base font-semibold", on ? "border-accent bg-accent/15 text-accent" : "border-border text-muted")}
                    aria-pressed={on}
                  >
                    {w}
                  </button>
                );
              })}
            </div>
          </div>
          <Field label="Início do expediente" htmlFor="g-start" className="mb-3 mr-4">
            <TextInput id="g-start" type="time" defaultValue={s.workStart} onBlur={(e) => e.target.value && e.target.value !== s.workStart && saveSettings({ workStart: e.target.value }, "Início do expediente " + e.target.value)} />
          </Field>
          <Field label="Fim do expediente" htmlFor="g-end" className="mb-3">
            <TextInput id="g-end" type="time" defaultValue={s.workEnd} onBlur={(e) => e.target.value && e.target.value !== s.workEnd && saveSettings({ workEnd: e.target.value }, "Fim do expediente " + e.target.value)} />
          </Field>
        </div>
        <p className="text-sm text-muted">O campeão da semana é apurado na sexta, no fim do expediente. "Fantasma" e outras conquistas de fim de dia só saem depois desse horário.</p>
        <div className="mt-4">
          <div className="mb-1 text-sm font-semibold">Feriados</div>
          <div className="flex items-center">
            <TextInput type="date" value={holiday} onChange={(e) => setHoliday(e.target.value)} aria-label="Data do feriado" className="max-w-xs" />
            <Button
              className="ml-2"
              onClick={() => {
                if (!holiday) return;
                if (s.holidays.indexOf(holiday) < 0) saveSettings({ holidays: s.holidays.concat(holiday).sort() }, "Feriado " + br(holiday));
                setHoliday("");
              }}
              icon={<Plus className="h-5 w-5" />}
            >
              Adicionar
            </Button>
          </div>
          <div className="mt-2 flex flex-wrap">
            {s.holidays.map((h) => (
              <span key={h} className="mb-2 mr-2 flex items-center rounded-full bg-surface-2 py-1 pl-3 pr-1 text-sm">
                {br(h)}
                <button type="button" aria-label={"Remover feriado " + br(h)} onClick={() => saveSettings({ holidays: s.holidays.filter((x) => x !== h) }, "Removeu feriado " + br(h))} className="ml-1 flex h-7 w-7 items-center justify-center rounded-full text-muted">
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      </Section>

      {/* Regras */}
      <Section title="Regras de vitória e de nível">
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="Desempate do campeão (e da ordem do ranking)" htmlFor="g-tie">
            <Select id="g-tie" value={s.tieBreak} onChange={(e) => saveSettings({ tieBreak: e.target.value as GamificationSettings["tieBreak"] }, "Desempate: " + e.target.value)}>
              <option value="primeiro">Quem chegou primeiro ao número (atual)</option>
              <option value="menos-rejeitados">Menos chamados rejeitados (depois, quem chegou primeiro)</option>
            </Select>
          </Field>
          <Field label="Começa a perder nível depois de (semanas sem vencer)" htmlFor="g-grace">
            <Select id="g-grace" value={String(s.decayGraceWeeks)} onChange={(e) => saveSettings({ decayGraceWeeks: Number(e.target.value) }, "Perda de nível após " + e.target.value + " semanas")}>
              {[1, 2, 3, 4, 6, 8].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "semana" : "semanas"}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Níveis perdidos por semana sem vencer (depois disso)" htmlFor="g-per">
            <Select id="g-per" value={String(s.decayPerWeek)} onChange={(e) => saveSettings({ decayPerWeek: Number(e.target.value) }, "Perde " + e.target.value + " nível(is) por semana")}>
              {[0, 1, 2].map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? "Nenhum (não perde nível)" : n + (n === 1 ? " nível" : " níveis")}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex items-end">
            <Toggle
              checked={s.negativesEnabled}
              onChange={(v) => saveSettings({ negativesEnabled: v }, v ? "Ligou conquistas negativas" : "Desligou conquistas negativas")}
              label="Conquistas negativas / humorísticas"
              description="Tartaruga, Fantasma, CEO do Retrabalho… Só diversão: nunca tiram pontos."
            />
          </div>
        </div>
        <p className="mt-3 text-sm text-muted">
          Vencer uma semana sobe 1 nível (até o 10). Semanas de férias, folga ou afastamento integral não contam. As medalhas já conquistadas nunca são apagadas.
        </p>
      </Section>

      {/* Ausências */}
      <Section title="Férias, folgas e afastamentos">
        <Button onClick={() => setAbsenceDraft({ reason: "ferias", participantId: st.participants[0]?.id })} icon={<Plus className="h-5 w-5" />} disabled={!st.participants.length}>
          Registrar ausência
        </Button>
        <ul className="mt-3">
          {st.absences.length === 0 && <li className="text-muted">Nenhuma ausência registrada.</li>}
          {st.absences.map((a) => (
            <li key={a.id} className="flex items-center border-b border-border/40 py-2 last:border-b-0">
              <span className="w-40 font-semibold">{nameOf(a.participantId)}</span>
              <span className="w-32 text-muted">{REASON_LABEL[a.reason]}</span>
              <span className="flex-1">
                {br(a.from)} a {br(a.to)}
                {a.note ? <span className="ml-2 text-sm text-muted">· {a.note}</span> : null}
              </span>
              <Button size="sm" variant="ghost" onClick={() => removeAbsence(a)} aria-label="Remover ausência">
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      </Section>

      {/* Catálogo */}
      <Section title="Conquistas (catálogo)" icon={<Award className="mr-2 h-5 w-5 text-accent" aria-hidden />}>
        <div className="mb-3 flex flex-wrap items-center">
          <Button variant="primary" onClick={() => setCreating(true)} icon={<Plus className="h-5 w-5" />}>
            Nova conquista
          </Button>
          <span className="ml-3 text-sm text-muted">Use emojis antigos (Android 7). Emojis novos aparecem como a inicial do nome no tablet.</span>
        </div>
        {(["emblema", "medalha", "nivel"] as const).map((kind) => (
          <div key={kind} className="mb-4">
            <h3 className="mb-2 text-lg font-semibold">{kind === "emblema" ? "Emblemas diários" : kind === "medalha" ? "Medalhas" : "Níveis evolutivos"}</h3>
            <ul className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(21rem, 1fr))" }}>
              {catalogAll
                .filter((d) => d.kind === kind)
                .map((d) => (
                  <li key={d.id} className="flex items-center rounded-2xl border border-border/50 px-3 py-2" data-catalogo={d.id}>
                    <AchievementIcon def={d} size={40} locked={!d.enabled || (!!d.negative && !s.negativesEnabled)} />
                    <span className="ml-3 min-w-0 flex-1">
                      <span className="block truncate font-semibold">
                        {d.name}
                        {d.negative && <span className="ml-1 text-xs text-muted">(negativa)</span>}
                        {!d.builtin && <span className="ml-1 text-xs text-accent">(criada)</span>}
                      </span>
                      <span className="block truncate text-xs" style={{ color: RARITY_COLOR[d.rarity] }}>
                        {RARITY_LABEL[d.rarity]} · <span className="text-muted">{d.description}</span>
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={d.enabled}
                      onChange={(e) => toggleDef(d, e.target.checked)}
                      aria-label={(d.enabled ? "Desativar " : "Ativar ") + d.name}
                      className="mx-2 h-5 w-5"
                    />
                    <Button size="sm" variant="ghost" onClick={() => setEditing(JSON.parse(JSON.stringify(d)))}>
                      Editar
                    </Button>
                    {!d.builtin && (
                      <Button size="sm" variant="ghost" onClick={() => setConfirmDeleteCustom(d)} aria-label={"Apagar " + d.name}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </Section>

      {/* Histórico e correções */}
      <Section title="Histórico de conquistas e correções">
        <div className="mb-3 flex flex-wrap items-end">
          <Field label="Filtrar pessoa" htmlFor="g-filter" className="mb-2 mr-3">
            <Select id="g-filter" value={filterPid} onChange={(e) => setFilterPid(e.target.value)}>
              <option value="">Todos</option>
              {st.participants.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Button className="mb-2" onClick={() => setGranting({ participantId: st.participants[0]?.id || "", achievementId: result.catalog[0]?.id || "", reason: "" })} disabled={!st.participants.length}>
            Conceder manualmente
          </Button>
        </div>
        {occ.length === 0 ? (
          <p className="text-muted">Nenhuma conquista ainda.</p>
        ) : (
          <ul data-historico-conquistas>
            {occ.map((o) => {
              const d = result.byId.get(o.achievementId)!;
              return (
                <li key={o.key} className="flex items-center border-b border-border/40 py-1.5 last:border-b-0">
                  <AchievementIcon def={d} size={32} />
                  <span className="ml-3 min-w-0 flex-1 truncate">
                    <b>{nameOf(o.participantId)}</b> · {d.name}
                    {o.manual && <span className="ml-1 text-xs text-muted">(manual)</span>}
                  </span>
                  <span className="tabular mr-2 text-sm text-muted">{new Date(o.at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: tz })}</span>
                  <Button size="sm" variant="ghost" onClick={() => setRevoking({ key: o.key, label: nameOf(o.participantId) + " · " + d.name, participantId: o.participantId, achievementId: o.achievementId })}>
                    Revogar
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section title="Reprocessar uma semana">
        <p className="mb-3 text-sm text-muted">
          As conquistas são recalculadas a partir dos chamados registrados, sempre com o mesmo resultado e sem duplicar. Reprocessar refaz a apuração da semana e deixa o resultado registrado na auditoria.
        </p>
        <div className="flex items-end">
          <Field label="Semana (sábado de início)" htmlFor="g-week" className="mr-2">
            <Select id="g-week" value={reprocessWeek} onChange={(e) => setReprocessWeek(e.target.value)}>
              <option value="">Escolha…</option>
              {weekKeys.map((w) => (
                <option key={w} value={w}>
                  {br(w)} – {br(addDays(w, 6))}
                </option>
              ))}
            </Select>
          </Field>
          <Button onClick={reprocess} disabled={!reprocessWeek} icon={<RotateCcw className="h-5 w-5" />}>
            Reprocessar
          </Button>
        </div>
        {result.weeks.length > 0 && (
          <ul className="mt-3 text-sm">
            {result.weeks
              .slice()
              .reverse()
              .slice(0, 8)
              .map((w) => (
                <li key={w.weekKey} className="py-0.5">
                  Semana de {br(w.weekKey)}: {w.championId ? "🏆 " + nameOf(w.championId) + " (" + w.counts[w.championId] + ")" : "sem campeão"}
                </li>
              ))}
          </ul>
        )}
      </Section>

      <Section title="Auditoria (alterações administrativas)">
        {st.audit.length === 0 ? (
          <p className="text-muted">Nenhuma alteração registrada.</p>
        ) : (
          <ul data-auditoria>
            {st.audit.slice(0, 80).map((a) => (
              <li key={a.id} className={cx("flex items-center border-b border-border/40 py-1.5 last:border-b-0", undoneIds.has(a.id) && "opacity-50 line-through")}>
                <span className="tabular w-32 flex-none text-sm text-muted">{new Date(a.createdAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: tz })}</span>
                <span className="w-24 flex-none font-semibold">{ACTION_LABEL[a.action]}</span>
                <span className="min-w-0 flex-1 truncate">
                  {a.participantId ? nameOf(a.participantId) + " · " : ""}
                  {a.achievementId ? (defOf(a.achievementId)?.name || a.achievementId) + " · " : ""}
                  <span className="text-muted">{a.reason}</span>
                </span>
                {(a.action === "revogar" || a.action === "conceder") && !undoneIds.has(a.id) && (
                  <Button size="sm" variant="ghost" onClick={() => undo(a)} icon={<Undo2 className="h-4 w-4" />}>
                    Desfazer
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {/* ------- modais ------- */}
      {(editing || creating) && (
        <DefEditor
          initial={editing}
          onCancel={() => {
            setEditing(null);
            setCreating(false);
          }}
          onSave={saveDef}
        />
      )}

      {absenceDraft && (
        <Modal
          open
          title="Registrar ausência"
          onClose={() => setAbsenceDraft(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setAbsenceDraft(null)}>
                Cancelar
              </Button>
              <Button variant="primary" className="ml-2" onClick={saveAbsence}>
                Salvar
              </Button>
            </>
          }
        >
          <Field label="Pessoa" htmlFor="ab-p">
            <Select id="ab-p" value={absenceDraft.participantId || ""} onChange={(e) => setAbsenceDraft({ ...absenceDraft, participantId: e.target.value })}>
              {st.participants.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Field label="De" htmlFor="ab-from">
              <TextInput id="ab-from" type="date" value={absenceDraft.from || ""} onChange={(e) => setAbsenceDraft({ ...absenceDraft, from: e.target.value, to: absenceDraft.to || e.target.value })} />
            </Field>
            <Field label="Até" htmlFor="ab-to">
              <TextInput id="ab-to" type="date" value={absenceDraft.to || ""} onChange={(e) => setAbsenceDraft({ ...absenceDraft, to: e.target.value })} />
            </Field>
          </div>
          <Field label="Motivo" htmlFor="ab-r" className="mt-3">
            <Select id="ab-r" value={absenceDraft.reason || "ferias"} onChange={(e) => setAbsenceDraft({ ...absenceDraft, reason: e.target.value as Absence["reason"] })}>
              {Object.entries(REASON_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Observação (opcional)" htmlFor="ab-n" className="mt-3">
            <TextInput id="ab-n" value={absenceDraft.note || ""} maxLength={80} onChange={(e) => setAbsenceDraft({ ...absenceDraft, note: e.target.value })} />
          </Field>
        </Modal>
      )}

      {revoking && (
        <Modal
          open
          title="Revogar conquista"
          onClose={() => setRevoking(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setRevoking(null)}>
                Cancelar
              </Button>
              <Button variant="danger" className="ml-2" onClick={doRevoke}>
                Revogar
              </Button>
            </>
          }
        >
          <p className="mb-3">{revoking.label}</p>
          <Field label="Motivo (fica na auditoria)" htmlFor="rv-r" required>
            <TextInput id="rv-r" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} autoFocus />
          </Field>
        </Modal>
      )}

      {granting && (
        <Modal
          open
          title="Conceder conquista manualmente"
          onClose={() => setGranting(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setGranting(null)}>
                Cancelar
              </Button>
              <Button variant="primary" className="ml-2" onClick={doGrant}>
                Conceder
              </Button>
            </>
          }
        >
          <Field label="Pessoa" htmlFor="gr-p">
            <Select id="gr-p" value={granting.participantId} onChange={(e) => setGranting({ ...granting, participantId: e.target.value })}>
              {st.participants.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Conquista" htmlFor="gr-a" className="mt-3">
            <Select id="gr-a" value={granting.achievementId} onChange={(e) => setGranting({ ...granting, achievementId: e.target.value })}>
              {result.catalog.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Motivo (fica na auditoria)" htmlFor="gr-r" className="mt-3" required>
            <TextInput id="gr-r" value={granting.reason} onChange={(e) => setGranting({ ...granting, reason: e.target.value })} maxLength={120} />
          </Field>
        </Modal>
      )}

      {confirmDeleteCustom && (
        <ConfirmDialog
          open
          danger
          title={"Apagar " + confirmDeleteCustom.name + "?"}
          message="A conquista sai do catálogo e das galerias. Os chamados não mudam."
          confirmLabel="Apagar"
          onCancel={() => setConfirmDeleteCustom(null)}
          onConfirm={() => {
            const d = confirmDeleteCustom;
            setConfirmDeleteCustom(null);
            deleteCustom(d);
          }}
        />
      )}
    </div>
  );
}

/** Formulário de conquista (editar uma existente ou criar a partir de um modelo). */
function DefEditor({ initial, onCancel, onSave }: { initial: AchievementDef | null; onCancel: () => void; onSave: (d: AchievementDef) => void }) {
  const [tpl, setTpl] = useState(0);
  const [d, setD] = useState<AchievementDef>(() => {
    if (initial) return initial;
    const t = RULE_TEMPLATES[0]!;
    return { id: "custom-" + createId(), kind: t.kind, rule: { type: t.type, params: { ...t.params } }, name: "", icon: "⭐", description: "", rarity: "rara", enabled: true, builtin: false };
  });
  const pickTemplate = (i: number) => {
    const t = RULE_TEMPLATES[i]!;
    setTpl(i);
    setD({ ...d, kind: t.kind, rule: { type: t.type, params: { ...t.params } }, negative: t.type === "rejeitados_semana" });
  };
  const setParam = (k: string, v: string) => {
    const isText = k === "hora" || k === "emblema";
    setD({ ...d, rule: { ...d.rule, params: { ...d.rule.params, [k]: isText ? v : Number(v.replace(/\D/g, "")) || 0 } } });
  };
  return (
    <Modal
      open
      title={initial ? "Editar conquista" : "Nova conquista"}
      onClose={onCancel}
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            Cancelar
          </Button>
          <Button variant="primary" className="ml-2" onClick={() => onSave(d)}>
            Salvar
          </Button>
        </>
      }
    >
      {!initial && (
        <Field label="Tipo de regra" htmlFor="df-t">
          <Select id="df-t" value={String(tpl)} onChange={(e) => pickTemplate(Number(e.target.value))}>
            {RULE_TEMPLATES.map((t, i) => (
              <option key={t.type + i} value={i}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <div className="mt-3 flex items-end">
        <Field label="Ícone (emoji)" htmlFor="df-i" className="mr-3 w-28">
          <TextInput id="df-i" value={d.icon} maxLength={4} onChange={(e) => setD({ ...d, icon: e.target.value })} className="text-center text-2xl" />
        </Field>
        <Field label="Nome" htmlFor="df-n" className="flex-1">
          <TextInput id="df-n" value={d.name} maxLength={40} onChange={(e) => setD({ ...d, name: e.target.value })} />
        </Field>
      </div>
      <Field label="Descrição / critério (aparece no perfil)" htmlFor="df-d" className="mt-3">
        <TextArea id="df-d" value={d.description} maxLength={160} rows={2} onChange={(e) => setD({ ...d, description: e.target.value })} />
      </Field>
      <Field label="Raridade" htmlFor="df-r" className="mt-3">
        <Select id="df-r" value={d.rarity} onChange={(e) => setD({ ...d, rarity: e.target.value as Rarity })}>
          {RARITY_ORDER.map((r) => (
            <option key={r} value={r}>
              {RARITY_LABEL[r]}
            </option>
          ))}
        </Select>
      </Field>
      {Object.keys(d.rule.params).length > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-3">
          {Object.entries(d.rule.params).map(([k, v]) => (
            <Field key={k} label={PARAM_LABEL[k] || k} htmlFor={"df-p-" + k}>
              <TextInput id={"df-p-" + k} value={String(v)} inputMode={k === "hora" || k === "emblema" ? "text" : "numeric"} onChange={(e) => setParam(k, e.target.value)} />
            </Field>
          ))}
        </div>
      )}
      <div className="mt-4">
        <Toggle checked={d.enabled} onChange={(v) => setD({ ...d, enabled: v })} label="Ativa" />
      </div>
    </Modal>
  );
}
