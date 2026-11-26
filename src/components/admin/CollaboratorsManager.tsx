"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Pencil, PartyPopper, Search, Sparkles, Trash2, UserPlus, X } from "lucide-react";
import type { Collaborator, MediaFraming, StoredMime } from "@/domain/types";
import { AVATAR_LIMITS } from "@/config/defaults";
import { suggestDisplayName, validateCollaborator, type CollaboratorDraft, type FieldErrors } from "@/domain/validation";
import { daysUntilBirthday } from "@/engines/birthdays";
import { errorMessage, useCollection } from "@/hooks/useCollection";
import { useAvatarUrls } from "@/hooks/useAvatarUrls";
import {
  INITIAL_CROP,
  formatBytes,
  loadImage,
  makeAvatar,
  makeReference,
  naturalSize,
  validateImageFile,
  type CropState,
  type Drawable,
} from "@/lib/image/avatar";
import { checkMedia, loadVideo, sizeTooSmall } from "@/lib/image/animated";
import { deleteImage, deleteImagesOf, saveAnimated, saveImage } from "@/services/avatars";
import { AnimatedAvatar } from "@/components/ui/AnimatedAvatar";
import { now as clockNow } from "@/lib/time/clock";
import { dateKeyAt } from "@/lib/time/zoned";
import { formatDayMonth, MONTHS_LONG } from "@/lib/time/format-ptbr";
import { createId } from "@/lib/utils/id";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Field, Select, TextArea, TextInput, Toggle } from "@/components/ui/Field";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { cx } from "@/components/ui/styles";
import { PageHeader } from "./AdminShell";
import { AvatarEditor } from "./AvatarEditor";
import { AnimatedFramingEditor } from "./AnimatedFramingEditor";

type ImageEdit =
  | { mode: "keep" }
  | { mode: "remove" }
  | { mode: "new"; img: HTMLImageElement; crop: CropState; fileName: string }
  | {
      mode: "animated";
      file: File;
      /** Object URL do arquivo (revogada ao trocar/fechar). */
      url: string;
      media: "image" | "video";
      mimeType: StoredMime;
      width: number;
      height: number;
      /** Primeiro quadro, para gerar o avatar estático. */
      poster: Drawable;
    };

const ACCEPT_AVATAR = "image/png,image/jpeg,image/webp,image/gif,image/apng,video/mp4,video/webm";
const DEFAULT_FRAMING: MediaFraming = { zoom: 1, x: 0, y: 0 };

const EMPTY: CollaboratorDraft = {
  fullName: "",
  displayName: "",
  birthdayDay: "",
  birthdayMonth: "",
  department: "",
  jobTitle: "",
  birthdayMessage: "",
  active: true,
};

function toDraft(c: Collaborator): CollaboratorDraft {
  return {
    fullName: c.fullName,
    displayName: c.displayName,
    birthdayDay: String(c.birthdayDay),
    birthdayMonth: String(c.birthdayMonth),
    department: c.department,
    jobTitle: c.jobTitle ?? "",
    birthdayMessage: c.birthdayMessage ?? "",
    active: c.active,
  };
}

export function CollaboratorsManager() {
  const { items, loading, error, settings, create, update, remove } = useCollection("collaborators");
  const toast = useToast();
  const timeZone = settings?.timeZone ?? "America/Sao_Paulo";
  const today = dateKeyAt(clockNow(), timeZone);

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"ativos" | "inativos" | "todos">("ativos");
  const [dept, setDept] = useState("");
  const [editing, setEditing] = useState<{ id: string | null; draft: CollaboratorDraft } | null>(null);
  const [avatarEdit, setAvatarEdit] = useState<ImageEdit>({ mode: "keep" });
  const [framing, setFraming] = useState<MediaFraming>(DEFAULT_FRAMING);
  // Libera a Object URL da animação quando ela é trocada ou o formulário fecha.
  useEffect(() => {
    const e = avatarEdit;
    return () => {
      if (e.mode === "animated") URL.revokeObjectURL(e.url);
    };
  }, [avatarEdit]);
  const [refEdit, setRefEdit] = useState<ImageEdit>({ mode: "keep" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<Collaborator | null>(null);
  const avatarInput = useRef<HTMLInputElement | null>(null);
  const refInput = useRef<HTMLInputElement | null>(null);

  const departments = useMemo(
    () => Array.from(new Set(items.map((c) => c.department))).sort((a, b) => a.localeCompare(b, "pt-BR")),
    [items],
  );

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((c) => (status === "todos" ? true : status === "ativos" ? c.active : !c.active))
      .filter((c) => !dept || c.department === dept)
      .filter((c) => !q || (c.fullName + " " + c.displayName + " " + c.department + " " + (c.jobTitle || "")).toLowerCase().indexOf(q) >= 0)
      .sort((a, b) => a.fullName.localeCompare(b.fullName, "pt-BR"));
  }, [items, query, status, dept]);

  const current = editing?.id ? items.find((c) => c.id === editing.id) : undefined;
  const urls = useAvatarUrls(
    list.map((c) => c.avatarId).concat(current?.referencePhotoId, editing ? current?.animatedAvatar?.id : undefined),
  );

  const open = (c?: Collaborator) => {
    setErrors({});
    setAvatarEdit({ mode: "keep" });
    setRefEdit({ mode: "keep" });
    setEditing(c ? { id: c.id, draft: toDraft(c) } : { id: null, draft: { ...EMPTY } });
  };

  const setDraft = (patch: Partial<CollaboratorDraft>) =>
    setEditing((e) => (e ? { ...e, draft: { ...e.draft, ...patch } } : e));

  const pickAvatar = async (file: File | undefined) => {
    if (!file) return;
    let check;
    try {
      check = await checkMedia(file);
    } catch (e) {
      toast("error", errorMessage(e));
      return;
    }
    if (!check.animated) {
      // Imagem estática (inclui GIF/WebP de um quadro): recorte no canvas.
      if (file.size > AVATAR_LIMITS.maxInputBytes) {
        toast("error", "Arquivo muito grande (máximo 15 MB).");
        return;
      }
      try {
        const img = await loadImage(file);
        setAvatarEdit({ mode: "new", img, crop: { ...INITIAL_CROP }, fileName: file.name });
      } catch (e) {
        toast("error", errorMessage(e));
      }
      return;
    }
    // Animação: guarda o arquivo intacto + gera o primeiro quadro.
    let url = "";
    try {
      let poster: Drawable;
      if (check.media === "video") {
        const v = await loadVideo(file);
        poster = v.video;
        url = v.url;
      } else {
        poster = await loadImage(file);
        url = URL.createObjectURL(file);
      }
      const { w, h } = naturalSize(poster);
      if (sizeTooSmall(w, h)) {
        URL.revokeObjectURL(url);
        toast("error", "Resolução muito baixa (" + w + "×" + h + "). Use pelo menos 256 px; o ideal é 512 px.");
        return;
      }
      if (check.warning) toast("info", check.warning);
      setFraming(DEFAULT_FRAMING);
      setAvatarEdit({ mode: "animated", file, url, media: check.media, mimeType: check.mimeType, width: w, height: h, poster });
    } catch (e) {
      if (url) URL.revokeObjectURL(url);
      toast("error", errorMessage(e));
    }
  };

  const pickFile = async (file: File | undefined, kind: "avatar" | "referencia") => {
    if (!file) return;
    if (kind === "avatar") return pickAvatar(file);
    const problem = validateImageFile(file);
    if (problem) {
      toast("error", problem);
      return;
    }
    try {
      const img = await loadImage(file);
      setRefEdit({ mode: "new", img, crop: { ...INITIAL_CROP }, fileName: file.name });
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  const save = async () => {
    if (!editing) return;
    const r = validateCollaborator(editing.draft, current);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setBusy(true);
    const id = editing.id ?? createId();
    const created: string[] = [];
    try {
      // 1) Imagens primeiro: é a parte que pode falhar por falta de espaço.
      let avatarId = current?.avatarId;
      let animatedAvatar = current?.animatedAvatar;
      if (avatarEdit.mode === "new") {
        const rec = await saveImage(id, "avatar", await makeAvatar(avatarEdit.img, avatarEdit.crop));
        created.push(rec.id);
        avatarId = rec.id;
        animatedAvatar = undefined;
      } else if (avatarEdit.mode === "animated") {
        // Estático (primeiro quadro, mesmo enquadramento) + arquivo animado original.
        const still = await makeAvatar(avatarEdit.poster, { ...framing, rotation: 0 });
        const stillRec = await saveImage(id, "avatar", still);
        created.push(stillRec.id);
        const animRec = await saveAnimated(id, avatarEdit.file, avatarEdit.mimeType, avatarEdit.width, avatarEdit.height);
        created.push(animRec.id);
        avatarId = stillRec.id;
        animatedAvatar = { id: animRec.id, media: avatarEdit.media, width: avatarEdit.width, height: avatarEdit.height, framing };
      } else if (avatarEdit.mode === "remove") {
        avatarId = undefined;
        animatedAvatar = undefined;
      }

      let referencePhotoId = current?.referencePhotoId;
      if (refEdit.mode === "new") {
        const rec = await saveImage(id, "referencia", await makeReference(refEdit.img, refEdit.crop.rotation));
        created.push(rec.id);
        referencePhotoId = rec.id;
      } else if (refEdit.mode === "remove") referencePhotoId = undefined;

      // 2) Colaborador.
      const value = { ...r.value, avatarId, animatedAvatar, referencePhotoId };
      if (editing.id) await update(editing.id, value);
      else await create({ ...value, id });

      // 3) Remove imagens substituídas/removidas.
      if (current?.avatarId && current.avatarId !== avatarId) await deleteImage(current.avatarId);
      if (current?.animatedAvatar && current.animatedAvatar.id !== animatedAvatar?.id) await deleteImage(current.animatedAvatar.id);
      if (current?.referencePhotoId && current.referencePhotoId !== referencePhotoId) await deleteImage(current.referencePhotoId);

      toast("success", editing.id ? "Colaborador atualizado." : "Colaborador cadastrado.");
      setEditing(null);
    } catch (e) {
      for (const c of created) await deleteImage(c).catch(() => undefined);
      toast("error", "Não foi possível salvar: " + errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await deleteImagesOf(toDelete.id);
      await remove(toDelete.id);
      toast("success", "Colaborador excluído.");
      setToDelete(null);
    } catch (e) {
      toast("error", "Não foi possível excluir: " + errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const d = editing?.draft;
  const currentAvatarUrl = current?.avatarId ? urls[current.avatarId] : undefined;
  const currentRefUrl = current?.referencePhotoId ? urls[current.referencePhotoId] : undefined;

  return (
    <>
      <PageHeader
        title="Colaboradores"
        subtitle={loading ? "Carregando…" : items.filter((c) => c.active).length + " ativo(s) · " + items.length + " no total"}
        actions={
          <Button variant="primary" icon={<UserPlus className="h-5 w-5" />} onClick={() => open()}>
            Novo colaborador
          </Button>
        }
      />
      {error && <p className="mb-4 rounded-xl bg-alert-15/15 p-3 text-alert-15">{error}</p>}

      <div className="card mb-4 flex flex-wrap items-center p-4">
        <div className="relative mb-2 mr-3 min-w-[14rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-muted" aria-hidden />
          <TextInput placeholder="Buscar por nome, setor ou cargo" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-10" aria-label="Buscar" />
        </div>
        <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="mb-2 mr-3 w-40" aria-label="Situação">
          <option value="ativos">Ativos</option>
          <option value="inativos">Inativos</option>
          <option value="todos">Todos</option>
        </Select>
        <Select value={dept} onChange={(e) => setDept(e.target.value)} className="mb-2 w-52" aria-label="Setor">
          <option value="">Todos os setores</option>
          {departments.map((x) => (
            <option key={x} value={x}>{x}</option>
          ))}
        </Select>
      </div>

      {!loading && list.length === 0 ? (
        <div className="card p-10 text-center text-lg text-muted">
          {items.length === 0 ? "Nenhum colaborador cadastrado ainda." : "Nenhum colaborador com esses filtros."}
        </div>
      ) : (
        <ul className="card divide-y divide-border/50">
          {list.map((c) => {
            const days = daysUntilBirthday(c, today);
            return (
              <li key={c.id} className={cx("flex items-center px-4 py-3", !c.active && "opacity-55")}>
                <Avatar person={c} src={c.avatarId ? urls[c.avatarId] : undefined} className="h-14 w-14 flex-none text-lg" />
                <div className="ml-4 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center">
                    <span className="mr-2 text-lg font-semibold">{c.displayName}</span>
                    <span className="mr-2 truncate text-base text-muted">{c.fullName}</span>
                    {c.animatedAvatar && (
                      <span className="mr-2 inline-flex items-center rounded-full bg-cat-evento/15 px-2 py-0.5 text-xs font-semibold text-cat-evento">
                        <Sparkles className="mr-1 h-3 w-3" aria-hidden />
                        Animado
                      </span>
                    )}
                    {!c.active && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted">Inativo</span>}
                  </div>
                  <div className="text-sm text-muted">
                    {c.department}
                    {c.jobTitle ? " · " + c.jobTitle : ""} · Aniversário {formatDayMonth(c.birthdayDay, c.birthdayMonth)}
                    {c.active && days === 0 && <span className="ml-2 rounded-full bg-cat-evento/20 px-2 py-0.5 text-xs font-semibold text-cat-evento">Hoje!</span>}
                    {c.active && days > 0 && days <= 7 && <span className="ml-2 text-xs">em {days} dia(s)</span>}
                  </div>
                </div>
                <div className="ml-2 flex flex-none">
                  <a
                    href={"/painel/?preview=" + encodeURIComponent(c.id)}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-cat-evento active:bg-surface-2"
                    aria-label={"Pré-visualizar comemoração de " + c.displayName}
                    title="Pré-visualizar comemoração"
                  >
                    <PartyPopper className="h-5 w-5" />
                  </a>
                  <Button variant="ghost" aria-label={"Editar " + c.displayName} icon={<Pencil className="h-5 w-5" />} onClick={() => open(c)} />
                  <Button variant="ghost" aria-label={"Excluir " + c.displayName} icon={<Trash2 className="h-5 w-5 text-alert-15" />} onClick={() => setToDelete(c)} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Modal
        open={!!editing}
        wide
        title={editing?.id ? "Editar colaborador" : "Novo colaborador"}
        onClose={() => !busy && setEditing(null)}
        footer={
          <>
            <Button onClick={() => setEditing(null)} disabled={busy}>Cancelar</Button>
            <Button variant="primary" className="ml-3" onClick={save} disabled={busy}>{busy ? "Salvando…" : "Salvar"}</Button>
          </>
        }
      >
        {d && (
          <form onSubmit={(e) => { e.preventDefault(); save(); }} className="grid grid-cols-1 gap-4 sm:grid-cols-6">
            <Field label="Nome completo" htmlFor="cl-full" required error={errors.fullName} className="sm:col-span-4">
              <TextInput
                id="cl-full"
                value={d.fullName}
                maxLength={120}
                invalid={!!errors.fullName}
                autoFocus
                onChange={(e) => setDraft({ fullName: e.target.value })}
                onBlur={() => !d.displayName && setDraft({ displayName: suggestDisplayName(d.fullName) })}
              />
            </Field>
            <Field label="Nome de exibição" htmlFor="cl-display" required error={errors.displayName} hint="Aparece grande na tela." className="sm:col-span-2">
              <TextInput id="cl-display" value={d.displayName} maxLength={30} invalid={!!errors.displayName} onChange={(e) => setDraft({ displayName: e.target.value })} />
            </Field>
            <Field label="Dia do aniversário" htmlFor="cl-day" required error={errors.birthdayDay} className="sm:col-span-2">
              <Select id="cl-day" value={d.birthdayDay} invalid={!!errors.birthdayDay} onChange={(e) => setDraft({ birthdayDay: e.target.value })}>
                <option value="">Dia</option>
                {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => <option key={n} value={String(n)}>{n}</option>)}
              </Select>
            </Field>
            <Field label="Mês" htmlFor="cl-month" required error={errors.birthdayMonth} hint="Sem ano: a idade nunca é exibida." className="sm:col-span-2">
              <Select id="cl-month" value={d.birthdayMonth} invalid={!!errors.birthdayMonth} onChange={(e) => setDraft({ birthdayMonth: e.target.value })}>
                <option value="">Mês</option>
                {MONTHS_LONG.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
              </Select>
            </Field>
            <div className="flex items-end sm:col-span-2">
              <Toggle checked={d.active} onChange={(v) => setDraft({ active: v })} label="Ativo" description="Inativos não são comemorados." />
            </div>
            <Field label="Setor" htmlFor="cl-dept" required error={errors.department} className="sm:col-span-3">
              <TextInput id="cl-dept" list="cl-depts" value={d.department} maxLength={60} invalid={!!errors.department} onChange={(e) => setDraft({ department: e.target.value })} />
              <datalist id="cl-depts">{departments.map((x) => <option key={x} value={x} />)}</datalist>
            </Field>
            <Field label="Cargo (opcional)" htmlFor="cl-job" className="sm:col-span-3">
              <TextInput id="cl-job" value={d.jobTitle} maxLength={60} onChange={(e) => setDraft({ jobTitle: e.target.value })} />
            </Field>
            <Field label="Mensagem de aniversário (opcional)" htmlFor="cl-msg" error={errors.birthdayMessage} hint="Aparece na tela comemorativa." className="sm:col-span-6">
              <TextArea id="cl-msg" rows={2} maxLength={200} value={d.birthdayMessage} onChange={(e) => setDraft({ birthdayMessage: e.target.value })} />
            </Field>

            {/* Avatar */}
            <div className="rounded-2xl border border-border/60 p-4 sm:col-span-6">
              <div className="mb-3 flex flex-wrap items-center justify-between">
                <h3 className="text-lg font-semibold">Avatar</h3>
                <div className="flex">
                  <Button size="sm" icon={<ImagePlus className="h-4 w-4" />} onClick={() => avatarInput.current?.click()}>
                    {avatarEdit.mode === "new" || avatarEdit.mode === "animated" || current?.avatarId ? "Trocar" : "Enviar imagem ou animação"}
                  </Button>
                  {(avatarEdit.mode === "new" || avatarEdit.mode === "animated" || (avatarEdit.mode === "keep" && current?.avatarId)) && (
                    <Button size="sm" variant="ghost" className="ml-2" icon={<X className="h-4 w-4" />} onClick={() => setAvatarEdit({ mode: "remove" })}>
                      Remover
                    </Button>
                  )}
                </div>
                <input
                  ref={avatarInput}
                  type="file"
                  accept={ACCEPT_AVATAR}
                  className="hidden"
                  onChange={(e) => {
                    pickFile(e.target.files?.[0], "avatar");
                    e.target.value = "";
                  }}
                />
              </div>
              {avatarEdit.mode === "new" ? (
                <AvatarEditor image={avatarEdit.img} crop={avatarEdit.crop} onChange={(crop) => setAvatarEdit({ ...avatarEdit, crop })} />
              ) : avatarEdit.mode === "animated" ? (
                <AnimatedFramingEditor
                  url={avatarEdit.url}
                  media={avatarEdit.media}
                  width={avatarEdit.width}
                  height={avatarEdit.height}
                  framing={framing}
                  onChange={setFraming}
                  sizeLabel={formatBytes(avatarEdit.file.size)}
                />
              ) : avatarEdit.mode === "keep" && current?.animatedAvatar && urls[current.animatedAvatar.id] ? (
                <div className="flex items-center">
                  <AnimatedAvatar
                    url={urls[current.animatedAvatar.id]!}
                    media={current.animatedAvatar.media}
                    width={current.animatedAvatar.width}
                    height={current.animatedAvatar.height}
                    framing={current.animatedAvatar.framing}
                    className="h-24 w-24"
                    fallback={<Avatar person={current} src={currentAvatarUrl} className="h-24 w-24 text-2xl" />}
                  />
                  <p className="ml-4 text-sm text-muted">Avatar animado atual (aparece animado na comemoração). Para ajustar o enquadramento, envie o arquivo novamente.</p>
                </div>
              ) : (
                <div className="flex items-center">
                  <Avatar
                    person={{ id: editing?.id || "novo", fullName: d.fullName || "?", displayName: d.displayName || "?" }}
                    src={avatarEdit.mode === "keep" ? currentAvatarUrl : undefined}
                    className="h-24 w-24 text-2xl"
                  />
                  <p className="ml-4 text-sm text-muted">
                    {avatarEdit.mode === "remove"
                      ? "O avatar será removido ao salvar. Será usado o avatar padrão com as iniciais."
                      : currentAvatarUrl
                        ? "Avatar atual."
                        : "Sem avatar: o painel usa as iniciais. Envie a imagem 3D cartoon (PNG, JPG ou WebP) ou uma animação (WebP animado, MP4, GIF)."}
                  </p>
                </div>
              )}
            </div>

            {/* Foto de referência */}
            <div className="rounded-2xl border border-border/60 p-4 sm:col-span-6">
              <div className="flex flex-wrap items-center justify-between">
                <div>
                  <h3 className="text-lg font-semibold">Foto de referência (opcional)</h3>
                  <p className="text-sm text-muted">Fica só neste aparelho. Não aparece no painel.</p>
                </div>
                <div className="flex">
                  <Button size="sm" icon={<ImagePlus className="h-4 w-4" />} onClick={() => refInput.current?.click()}>
                    Enviar foto
                  </Button>
                  {(refEdit.mode === "new" || (refEdit.mode === "keep" && current?.referencePhotoId)) && (
                    <Button size="sm" variant="ghost" className="ml-2" icon={<X className="h-4 w-4" />} onClick={() => setRefEdit({ mode: "remove" })}>
                      Remover
                    </Button>
                  )}
                </div>
                <input
                  ref={refInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    pickFile(e.target.files?.[0], "referencia");
                    e.target.value = "";
                  }}
                />
              </div>
              {refEdit.mode === "new" && <p className="mt-2 text-sm">Nova foto: {refEdit.fileName} (será reduzida para 512 px)</p>}
              {refEdit.mode === "keep" && currentRefUrl && <img src={currentRefUrl} alt="Foto de referência" className="mt-3 h-24 rounded-xl" />}
              {refEdit.mode === "remove" && <p className="mt-2 text-sm text-muted">A foto será removida ao salvar.</p>}
            </div>
            <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={!!toDelete}
        title="Excluir colaborador"
        busy={busy}
        message={toDelete && <>Excluir <b>{toDelete.fullName}</b>, com avatar e foto? Esta ação não pode ser desfeita.</>}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
