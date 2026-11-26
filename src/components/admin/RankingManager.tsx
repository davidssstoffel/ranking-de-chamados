"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Eraser, ExternalLink, ImagePlus, Minus, Pencil, Plus, Trash2, Trophy, UserPlus, X, XCircle, Zap } from "lucide-react";
import type { Collaborator, RankingEntry, RankingParticipant, RankingSettings } from "@/domain/types";
import { createDefaultRankingSettings } from "@/config/defaults";
import { DEFAULT_PARTICIPANT_COLORS, countFor, moveHistory, pastWinners, standings, weekOf } from "@/engines/ranking";
import { errorMessage } from "@/hooks/useCollection";
import { participantAvatarId } from "@/hooks/useRankingData";
import { useAvatarUrls } from "@/hooks/useAvatarUrls";
import { INITIAL_CROP, loadImage, makeAvatar, makeCutout, validateImageFile, type CropState, type ProcessedImage } from "@/lib/image/avatar";
import { now as clockNow } from "@/lib/time/clock";
import { dateKeyAt, parseDateKey } from "@/lib/time/zoned";
import { createId } from "@/lib/utils/id";
import { deleteImage, saveImage } from "@/services/avatars";
import { getStorage } from "@/storage";
import { notifyDataChanged, onDataChanged } from "@/storage/events";
import { loadSettings } from "@/storage/settings";
import { Button } from "@/components/ui/Button";
import { Field, Select, TextInput, Toggle } from "@/components/ui/Field";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { cx } from "@/components/ui/styles";
import { MEDAL, RankAvatar } from "@/components/ranking/RankingScreen";
import { PageHeader } from "./AdminShell";
import { AvatarEditor } from "./AvatarEditor";

interface State {
  participants: RankingParticipant[];
  entries: RankingEntry[];
  settings: RankingSettings;
  collaborators: Collaborator[];
  timeZone: string;
}

type AvatarChoice =
  | { kind: "keep" }
  | { kind: "none" }
  | { kind: "collaborator"; id: string }
  | { kind: "upload"; img: HTMLImageElement; crop: CropState }
  | { kind: "cutout"; image: ProcessedImage; url: string; transparent: boolean };

interface Draft {
  id?: string;
  name: string;
  color: string;
  active: boolean;
  avatar: AvatarChoice;
}

function shortDate(key: string): string {
  const d = parseDateKey(key);
  return String(d.day).padStart(2, "0") + "/" + String(d.month).padStart(2, "0");
}

export function RankingManager() {
  const toast = useToast();
  const [st, setSt] = useState<State | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<RankingParticipant | null>(null);
  const [editTotal, setEditTotal] = useState<{ id: string; value: string } | null>(null);
  const [clearing, setClearing] = useState<"semana" | "chamados" | "tudo" | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const cutoutInput = useRef<HTMLInputElement | null>(null);

  // Libera a prévia da foto recortada ao trocar/fechar.
  const cutoutUrl = editing && editing.avatar.kind === "cutout" ? editing.avatar.url : null;
  useEffect(() => {
    return () => {
      if (cutoutUrl) URL.revokeObjectURL(cutoutUrl);
    };
  }, [cutoutUrl]);

  const reload = useCallback(async () => {
    try {
      const { store } = await getStorage();
      const iso = new Date(clockNow()).toISOString();
      const [participants, entries, rs, collaborators, app] = await Promise.all([
        store.rankingParticipants.list(),
        store.rankingEntries.list(),
        store.rankingSettings.get(),
        store.collaborators.list(),
        loadSettings(store, iso),
      ]);
      setSt({
        participants: participants.sort((a, b) => a.sortOrder - b.sortOrder),
        entries,
        settings: rs ?? createDefaultRankingSettings(iso),
        collaborators: collaborators.filter((c) => c.active).sort((a, b) => a.displayName.localeCompare(b.displayName)),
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

  const now = clockNow();
  const tz = st?.timeZone || "America/Sao_Paulo";
  const week = weekOf(now, tz);
  const today = dateKeyAt(now, tz);
  const ranked = useMemo(
    () => (st ? standings(st.participants, st.entries, week.key, today, tz) : []),
    [st, week.key, today, tz],
  );
  const winners = useMemo(() => (st ? pastWinners(st.participants, st.entries, week.key, tz) : []), [st, week.key, tz]);
  const moves = useMemo(() => (st ? moveHistory(st.participants, st.entries, week.key) : []), [st, week.key]);
  const urls = useAvatarUrls(st ? st.participants.map((p) => participantAvatarId(p, st.collaborators)) : []);

  if (!st) return <p className="text-muted">Carregando…</p>;

  const srcOf = (p: RankingParticipant) => {
    const id = participantAvatarId(p, st.collaborators);
    return id ? urls[id] : undefined;
  };
  const posOf = (id: string) => ranked.find((r) => r.participant.id === id);

  // ---------------------------------------------------------------- placar
  const addEntry = async (participantId: string, delta: number, kind?: "rejeitado") => {
    if (!delta) return;
    try {
      const { store } = await getStorage();
      await store.rankingEntries.create({ participantId, weekKey: weekOf(clockNow(), tz).key, delta, ...(kind ? { kind } : {}) });
      notifyDataChanged();
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  const saveTotal = async () => {
    if (!editTotal) return;
    const n = parseInt(editTotal.value, 10);
    if (!(n >= 0 && n <= 9999)) {
      toast("error", "Digite um número de 0 a 9999.");
      return;
    }
    const current = countFor(st.entries, editTotal.id, week.key);
    await addEntry(editTotal.id, n - current);
    setEditTotal(null);
  };

  // ---------------------------------------------------------- participantes
  const openNew = () => {
    const used = new Set(st.participants.map((p) => p.color));
    const color = DEFAULT_PARTICIPANT_COLORS.find((c) => !used.has(c)) || DEFAULT_PARTICIPANT_COLORS[0]!;
    setNameError(null);
    setEditing({ name: "", color, active: true, avatar: { kind: "none" } });
  };

  const openEdit = (p: RankingParticipant) => {
    setNameError(null);
    setEditing({
      id: p.id,
      name: p.name,
      color: p.color,
      active: p.active,
      avatar: p.collaboratorId ? { kind: "collaborator", id: p.collaboratorId } : p.avatarId ? { kind: "keep" } : { kind: "none" },
    });
  };

  const pickFile = async (file: File | undefined) => {
    if (!file || !editing) return;
    const problem = validateImageFile(file);
    if (problem) {
      toast("error", problem);
      return;
    }
    try {
      const img = await loadImage(file);
      setEditing({ ...editing, avatar: { kind: "upload", img, crop: { ...INITIAL_CROP } } });
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  const pickCutout = async (file: File | undefined) => {
    if (!file || !editing) return;
    if (file.type !== "image/png" && file.type !== "image/webp") {
      toast("error", "Para a foto sem fundo, use um arquivo PNG (ou WebP) com fundo transparente.");
      return;
    }
    const problem = validateImageFile(file);
    if (problem) {
      toast("error", problem);
      return;
    }
    try {
      const img = await loadImage(file);
      const out = await makeCutout(img);
      if (!out.transparent) toast("info", "Essa imagem parece ter fundo. Ela vai aparecer como um retângulo no pódio.");
      setEditing({ ...editing, avatar: { kind: "cutout", image: out, url: URL.createObjectURL(out.blob), transparent: out.transparent } });
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  const saveParticipant = async () => {
    if (!editing) return;
    const name = editing.name.trim();
    if (!name) {
      setNameError("Digite o nome.");
      return;
    }
    if (st.participants.some((p) => p.id !== editing.id && p.name.toLowerCase() === name.toLowerCase())) {
      setNameError("Já existe um participante com esse nome.");
      return;
    }
    setBusy(true);
    const id = editing.id || createId();
    const old = st.participants.find((p) => p.id === editing.id);
    let newAvatarId: string | undefined;
    try {
      const { store } = await getStorage();
      let avatarId = old?.avatarId;
      let collaboratorId: string | undefined;
      let photoStyle = old?.photoStyle;
      const a = editing.avatar;
      if (a.kind === "upload") {
        const rec = await saveImage(id, "avatar", await makeAvatar(a.img, a.crop));
        newAvatarId = rec.id;
        avatarId = rec.id;
        photoStyle = undefined;
      } else if (a.kind === "cutout") {
        const rec = await saveImage(id, "avatar", a.image);
        newAvatarId = rec.id;
        avatarId = rec.id;
        photoStyle = "recorte";
      } else if (a.kind === "collaborator") {
        collaboratorId = a.id;
        avatarId = undefined;
        photoStyle = undefined;
      } else if (a.kind === "none") {
        avatarId = undefined;
        photoStyle = undefined;
      }
      const data = { name, color: editing.color, active: editing.active, avatarId, collaboratorId, photoStyle };
      if (old) await store.rankingParticipants.update(id, data);
      else {
        const maxOrder = st.participants.reduce((m, p) => Math.max(m, p.sortOrder), 0);
        await store.rankingParticipants.create({ id, ...data, sortOrder: maxOrder + 1 } as never);
      }
      // Remove a foto antiga substituída/removida.
      if (old?.avatarId && old.avatarId !== avatarId) await deleteImage(old.avatarId);
      notifyDataChanged();
      setEditing(null);
      toast("success", old ? "Participante atualizado." : "Participante adicionado.");
    } catch (e) {
      if (newAvatarId) await deleteImage(newAvatarId).catch(() => undefined);
      toast("error", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const removeParticipant = async (p: RankingParticipant) => {
    try {
      const { store } = await getStorage();
      await store.rankingParticipants.remove(p.id);
      await store.rankingEntries.replaceWhere((e) => e.participantId !== p.id, []);
      if (p.avatarId) await deleteImage(p.avatarId);
      notifyDataChanged();
      toast("success", "Participante removido.");
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  // ---------------------------------------------------------- limpar testes
  const clearData = async (what: "semana" | "chamados" | "tudo") => {
    try {
      const { store } = await getStorage();
      if (what === "semana") {
        const wk = weekOf(clockNow(), tz).key;
        await store.rankingEntries.replaceWhere((e) => e.weekKey !== wk, []);
      } else {
        await store.rankingEntries.replaceWhere(() => false, []);
      }
      if (what === "tudo") {
        for (const p of st.participants) if (p.avatarId) await deleteImage(p.avatarId).catch(() => undefined);
        await store.rankingParticipants.replaceWhere(() => false, []);
      }
      notifyDataChanged();
      toast(
        "success",
        what === "semana" ? "Placar da semana zerado." : what === "chamados" ? "Todos os chamados e o histórico foram apagados." : "Ranking apagado por completo.",
      );
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  // ---------------------------------------------------------- configurações
  const saveSettings = async (patch: Partial<RankingSettings>) => {
    try {
      const { store } = await getStorage();
      await store.rankingSettings.save({ ...st.settings, ...patch, updatedAt: new Date(clockNow()).toISOString() });
      notifyDataChanged();
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  const active = st.participants.filter((p) => p.active);

  return (
    <div>
      <PageHeader
        title="Ranking de chamados"
        subtitle={
          <>
            Semana {shortDate(week.key)} – {shortDate(week.friday)} · zera na sexta às 23:00 e recomeça no sábado
          </>
        }
        actions={
          <>
            <a href="/ranking/" target="_blank" rel="noreferrer" className="mr-2 inline-flex h-11 items-center rounded-xl border border-border px-4 text-base">
              <ExternalLink className="mr-2 h-5 w-5" aria-hidden /> Abrir ranking
            </a>
            <Button variant="primary" onClick={openNew} icon={<UserPlus className="h-5 w-5" aria-hidden />}>
              Adicionar participante
            </Button>
          </>
        }
      />

      {/* Placar da semana */}
      {active.length === 0 ? (
        <div className="rounded-card border border-dashed border-border p-8 text-center text-muted">
          <Trophy className="mx-auto mb-3 h-10 w-10 opacity-60" aria-hidden />
          Adicione os participantes da equipe para começar o ranking.
        </div>
      ) : (
        <ul className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(17rem, 1fr))" }}>
          {active.map((p) => {
            const s = posOf(p.id);
            const count = s ? s.count : 0;
            const place = s ? s.position - 1 : 9;
            const medal = place < 3 && count > 0 ? MEDAL[place] : undefined;
            const editingThis = editTotal && editTotal.id === p.id;
            return (
              <li key={p.id} className="rounded-card border border-border/60 bg-surface p-4" data-participante={p.name}>
                <div className="flex items-center">
                  <RankAvatar participant={p} src={srcOf(p)} size={52} ring={medal} />
                  <div className="ml-3 min-w-0 flex-1">
                    <div className="truncate text-lg font-semibold">{p.name}</div>
                    <div className="text-sm text-muted">
                      {s ? <span style={medal ? { color: medal } : undefined}>{s.position}º lugar</span> : null}
                      {s && s.today > 0 ? " · +" + s.today + " hoje" : ""}
                      {s && s.rejectedWeek > 0 ? (
                        <span className="text-alert-15"> · {s.rejectedWeek} rejeitado{s.rejectedWeek > 1 ? "s" : ""}</span>
                      ) : null}
                    </div>
                  </div>
                  <span className="tabular ml-2 text-4xl font-bold" data-placar>
                    {count}
                  </span>
                </div>
                {editingThis ? (
                  <div className="mt-3 flex items-center">
                    <TextInput
                      aria-label={"Total de " + p.name}
                      inputMode="numeric"
                      value={editTotal!.value}
                      onChange={(e) => setEditTotal({ id: p.id, value: e.target.value.replace(/\D/g, "") })}
                      onKeyDown={(e) => e.key === "Enter" && saveTotal()}
                      autoFocus
                    />
                    <Button className="ml-2" variant="primary" onClick={saveTotal}>
                      Salvar
                    </Button>
                    <Button className="ml-1" variant="ghost" onClick={() => setEditTotal(null)} aria-label="Cancelar">
                      <X className="h-5 w-5" />
                    </Button>
                  </div>
                ) : (
                  <div className="mt-3 flex items-center">
                    <button
                      type="button"
                      aria-label={"Tirar 1 de " + p.name}
                      disabled={count === 0}
                      onClick={() => addEntry(p.id, -1)}
                      className="flex h-14 w-16 flex-none items-center justify-center rounded-xl border border-border text-muted active:bg-surface-2 disabled:opacity-40"
                    >
                      <Minus className="h-6 w-6" />
                    </button>
                    <button
                      type="button"
                      aria-label={"Somar 1 para " + p.name}
                      onClick={() => addEntry(p.id, 1)}
                      className="ml-2 flex h-14 flex-1 items-center justify-center rounded-xl bg-accent text-xl font-bold text-bg active:opacity-80"
                    >
                      <Plus className="mr-1 h-6 w-6" /> 1 chamado
                    </button>
                    <button
                      type="button"
                      aria-label={"Digitar o total de " + p.name}
                      title="Digitar o total"
                      onClick={() => setEditTotal({ id: p.id, value: String(count) })}
                      className="ml-2 flex h-14 w-12 flex-none items-center justify-center rounded-xl text-muted active:bg-surface-2"
                    >
                      <Pencil className="h-5 w-5" />
                    </button>
                  </div>
                )}
                {!editingThis && (
                  <button
                    type="button"
                    aria-label={"Chamado rejeitado de " + p.name}
                    disabled={count === 0}
                    onClick={() => addEntry(p.id, -1, "rejeitado")}
                    className="mt-2 flex h-10 w-full items-center justify-center rounded-xl border border-alert-15/40 text-base font-medium text-alert-15 active:bg-alert-15/10 disabled:opacity-40"
                  >
                    <XCircle className="mr-2 h-5 w-5" /> Chamado rejeitado (−1)
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {/* Participantes */}
        <section className="rounded-card border border-border/60 bg-surface p-5">
          <h2 className="mb-3 text-xl font-semibold">Participantes</h2>
          {st.participants.length === 0 ? (
            <p className="text-muted">Nenhum participante.</p>
          ) : (
            <ul>
              {st.participants.map((p) => (
                <li key={p.id} className="flex items-center border-b border-border/40 py-2 last:border-b-0">
                  <RankAvatar participant={p} src={srcOf(p)} size={36} />
                  <span className={cx("ml-3 min-w-0 flex-1 truncate text-base", !p.active && "text-muted line-through")}>{p.name}</span>
                  {!p.active && <span className="mr-2 text-sm text-muted">fora do ranking</span>}
                  <Button size="sm" variant="ghost" onClick={() => openEdit(p)} icon={<Pencil className="h-4 w-4" />}>
                    Editar
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(p)} aria-label={"Excluir " + p.name}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Exibição */}
        <section className="rounded-card border border-border/60 bg-surface p-5">
          <h2 className="mb-3 text-xl font-semibold">Exibição</h2>
          <Field label="Título da tela" htmlFor="rk-title">
            <TextInput
              id="rk-title"
              defaultValue={st.settings.title}
              maxLength={60}
              onBlur={(e) => e.target.value.trim() !== st.settings.title && saveSettings({ title: e.target.value.trim() || "Ranking de chamados" })}
            />
          </Field>
          <Field label="Parabéns ao vencedor na sexta a partir de" htmlFor="rk-congrats" className="mt-4" hint="Fica na tela até o ranking zerar, às 23:00.">
            <Select id="rk-congrats" value={String(st.settings.congratsHour)} onChange={(e) => saveSettings({ congratsHour: Number(e.target.value) })}>
              {[12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22].map((h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, "0")}:00
                </option>
              ))}
            </Select>
          </Field>
        </section>
      </div>

      <section className="mt-6 rounded-card border border-border/60 bg-surface p-5">
        <h2 className="mb-3 flex items-center text-xl font-semibold">
          <Zap className="mr-2 h-5 w-5" style={{ color: MEDAL[0] }} aria-hidden />
          Ultrapassagens da semana
        </h2>
        {moves.length === 0 ? (
          <p className="text-muted">Nenhuma mudança de posição ainda.</p>
        ) : (
          <ul data-historico>
            {moves.slice(0, 30).map((m) => (
              <li key={m.id} className="flex items-baseline border-b border-border/40 py-1.5 last:border-b-0">
                <span className="tabular mr-3 w-24 flex-none text-sm text-muted">
                  {new Date(m.at).toLocaleString("pt-BR", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: tz })}
                </span>
                <span>{m.text}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {winners.length > 0 && (
        <section className="mt-6 rounded-card border border-border/60 bg-surface p-5">
          <h2 className="mb-3 text-xl font-semibold">Campeões das últimas semanas</h2>
          <ul>
            {winners.map((w) => (
              <li key={w.weekKey} className="flex items-center border-b border-border/40 py-2 last:border-b-0">
                <Trophy className="mr-3 h-5 w-5" style={{ color: MEDAL[0] }} aria-hidden />
                <span className="w-40 text-muted">Semana de {shortDate(w.weekKey)}</span>
                <span className="flex-1 font-semibold">{w.name}</span>
                <span className="tabular">{w.count} chamados</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-6 rounded-card border border-alert-15/30 bg-surface p-5">
        <h2 className="mb-1 flex items-center text-xl font-semibold">
          <Eraser className="mr-2 h-5 w-5 text-alert-15" aria-hidden />
          Limpar dados de teste
        </h2>
        <p className="mb-4 text-base text-muted">Use depois de testar, antes de começar a competição de verdade. Vale para todos os aparelhos conectados.</p>
        <div className="flex flex-wrap">
          <Button className="mb-2 mr-2" onClick={() => setClearing("semana")}>
            Zerar o placar desta semana
          </Button>
          <Button className="mb-2 mr-2" onClick={() => setClearing("chamados")}>
            Apagar todos os chamados e o histórico
          </Button>
          <Button className="mb-2" variant="danger" onClick={() => setClearing("tudo")}>
            Apagar tudo (inclusive participantes)
          </Button>
        </div>
      </section>

      {clearing && (
        <ConfirmDialog
          open
          danger
          title={
            clearing === "semana"
              ? "Zerar o placar desta semana?"
              : clearing === "chamados"
                ? "Apagar todos os chamados e o histórico?"
                : "Apagar tudo do ranking?"
          }
          message={
            clearing === "semana"
              ? "Os chamados lançados nesta semana serão apagados e todos voltam para 0. As semanas anteriores continuam no histórico."
              : clearing === "chamados"
                ? "Todos os lançamentos (de todas as semanas), as ultrapassagens e os campeões anteriores serão apagados. Os participantes e as fotos continuam."
                : "Participantes, fotos, chamados e histórico serão apagados. As configurações de exibição continuam. Não dá para desfazer."
          }
          confirmLabel="Apagar"
          onCancel={() => setClearing(null)}
          onConfirm={() => {
            const w = clearing;
            setClearing(null);
            clearData(w);
          }}
        />
      )}

      {editing && (
        <Modal
          open
          title={editing.id ? "Editar participante" : "Novo participante"}
          onClose={() => !busy && setEditing(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setEditing(null)} disabled={busy}>
                Cancelar
              </Button>
              <Button variant="primary" className="ml-2" onClick={saveParticipant} disabled={busy}>
                {busy ? "Salvando…" : "Salvar"}
              </Button>
            </>
          }
        >
          <Field label="Nome" htmlFor="rk-name" error={nameError || undefined} required>
            <TextInput
              id="rk-name"
              value={editing.name}
              maxLength={40}
              onChange={(e) => {
                setNameError(null);
                setEditing({ ...editing, name: e.target.value });
              }}
              autoFocus
            />
          </Field>

          <Field label="Cor" className="mt-4">
            <div className="flex flex-wrap">
              {DEFAULT_PARTICIPANT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={"Cor " + c}
                  onClick={() => setEditing({ ...editing, color: c })}
                  className="mb-2 mr-2 h-9 w-9 rounded-full"
                  style={{ backgroundColor: c, boxShadow: editing.color === c ? "0 0 0 3px rgb(var(--fg))" : undefined }}
                />
              ))}
            </div>
          </Field>

          <Field label="Avatar" className="mt-2">
            <Select
              value={editing.avatar.kind === "collaborator" ? "c:" + editing.avatar.id : editing.avatar.kind}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "upload") fileInput.current?.click();
                else if (v === "cutout") cutoutInput.current?.click();
                else if (v.startsWith("c:")) setEditing({ ...editing, avatar: { kind: "collaborator", id: v.slice(2) } });
                else setEditing({ ...editing, avatar: { kind: v as "keep" | "none" } });
              }}
            >
              {editing.avatar.kind === "keep" && <option value="keep">Manter a foto atual</option>}
              {editing.avatar.kind === "cutout" && <option value="cutout-done">Foto sem fundo (prévia abaixo)</option>}
              <option value="cutout">Enviar foto PNG sem fundo (recomendado)…</option>
              <option value="none">Sem foto (iniciais na cor escolhida)</option>
              {editing.avatar.kind === "upload" && <option value="upload-done">Foto nova (ajuste abaixo)</option>}
              <option value="upload">Enviar uma foto comum (vira círculo)…</option>
              {st.collaborators.length > 0 && (
                <optgroup label="Usar o avatar de um colaborador">
                  {st.collaborators.map((c) => (
                    <option key={c.id} value={"c:" + c.id}>
                      {c.displayName}
                      {c.avatarId ? "" : " (sem avatar)"}
                    </option>
                  ))}
                </optgroup>
              )}
            </Select>
            <input
              ref={cutoutInput}
              type="file"
              accept="image/png,image/webp"
              className="hidden"
              aria-label="Foto PNG sem fundo"
              data-cutout-input
              onChange={(e) => {
                pickCutout(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                pickFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </Field>
          {editing.avatar.kind === "cutout" ? (
            <div className="mt-3 flex items-end">
              <div
                className="flex h-48 w-48 items-end justify-center rounded-xl border border-border"
                style={{
                  backgroundColor: "rgb(var(--surface-2))",
                  backgroundImage:
                    "linear-gradient(45deg, rgba(255,255,255,.06) 25%, transparent 25%, transparent 75%, rgba(255,255,255,.06) 75%), linear-gradient(45deg, rgba(255,255,255,.06) 25%, transparent 25%, transparent 75%, rgba(255,255,255,.06) 75%)",
                  backgroundSize: "20px 20px",
                  backgroundPosition: "0 0, 10px 10px",
                }}
              >
                <img src={editing.avatar.url} alt="Prévia" className="max-h-full max-w-full object-contain" data-cutout-preview />
              </div>
              <p className="ml-4 max-w-xs text-sm text-muted">
                {editing.avatar.transparent
                  ? "Fundo transparente detectado. No pódio a foto aparece solta, sem círculo nem borda, com a coroa em cima do 1º lugar."
                  : "Não encontrei fundo transparente: a foto vai aparecer como retângulo. Prefira um PNG sem fundo."}
              </p>
            </div>
          ) : editing.avatar.kind === "upload" ? (
            <div className="mt-3">
              <AvatarEditor
                image={editing.avatar.img}
                crop={editing.avatar.crop}
                onChange={(crop) => editing.avatar.kind === "upload" && setEditing({ ...editing, avatar: { ...editing.avatar, crop } })}
              />
            </div>
          ) : (
            <Button className="mt-2" size="sm" variant="ghost" onClick={() => cutoutInput.current?.click()} icon={<ImagePlus className="h-4 w-4" />}>
              Enviar foto PNG sem fundo
            </Button>
          )}

          <div className="mt-4">
            <Toggle
              checked={editing.active}
              onChange={(v) => setEditing({ ...editing, active: v })}
              label="Participa do ranking"
              description="Desligue para tirar alguém (férias, saiu da equipe) sem apagar o histórico."
            />
          </div>
        </Modal>
      )}

      {confirmDelete && (
        <ConfirmDialog
          open
          danger
          title={"Excluir " + confirmDelete.name + "?"}
          message="Os chamados lançados para essa pessoa também serão apagados, inclusive do histórico. Para só tirar do ranking, edite e desligue “Participa do ranking”."
          confirmLabel="Excluir"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const p = confirmDelete;
            setConfirmDelete(null);
            removeParticipant(p);
          }}
        />
      )}
    </div>
  );
}
