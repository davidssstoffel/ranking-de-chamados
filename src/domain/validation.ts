/**
 * Validação dos formulários do /admin.
 * Funções puras: recebem o rascunho do formulário e devolvem
 * { ok, value, errors } com mensagens em português por campo.
 */

import type { AppSettings, Collaborator } from "./types";
import type { CreateInput } from "@/storage/types";
import { daysInMonth, isTimeZoneSupported } from "@/lib/time/zoned";

export type FieldErrors = Record<string, string>;
export type ValidationResult<T> = { ok: true; value: T; errors: FieldErrors } | { ok: false; errors: FieldErrors };


function clean(s: string | undefined | null): string {
  return (s ?? "").replace(/\s+/g, " ").trim();
}

function optional(s: string | undefined | null): string | undefined {
  const v = clean(s);
  return v ? v : undefined;
}

function cleanMultiline(s: string | undefined | null): string | undefined {
  const v = (s ?? "").replace(/\r\n/g, "\n").trim();
  return v ? v : undefined;
}

function result<T>(errors: FieldErrors, value: T): ValidationResult<T> {
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value, errors };
}

// ---------------------------------------------------------------------------
// Configurações
// ---------------------------------------------------------------------------

export interface SettingsDraft {
  theme: string;
  reducedMotion: boolean;
  timeZone: string;
  celebrationStartHour: string;
  celebrationEndHour: string;
}

export function validateSettings(d: SettingsDraft, nowIso: string): ValidationResult<AppSettings> {
  const errors: FieldErrors = {};
  if (d.theme !== "dark" && d.theme !== "light") errors.theme = "Tema inválido.";
  const tz = clean(d.timeZone);
  if (!tz || !isTimeZoneSupported(tz)) errors.timeZone = "Fuso horário não reconhecido por este navegador.";
  const cStart = parseInt(d.celebrationStartHour, 10);
  const cEnd = parseInt(d.celebrationEndHour, 10);
  if (!(cStart >= 0 && cStart <= 23)) errors.celebrationStartHour = "Hora entre 0 e 23.";
  if (!(cEnd >= 0 && cEnd <= 23)) errors.celebrationEndHour = "Hora entre 0 e 23.";
  else if (cStart > cEnd) errors.celebrationEndHour = "Deve ser igual ou depois do início.";

  return result(errors, {
    id: "app",
    theme: d.theme as AppSettings["theme"],
    reducedMotion: d.reducedMotion,
    timeZone: tz,
    celebrationStartHour: cStart,
    celebrationEndHour: cEnd,
    updatedAt: nowIso,
  });
}

// ---------------------------------------------------------------------------
// Colaboradores
// ---------------------------------------------------------------------------

export interface CollaboratorDraft {
  fullName: string;
  displayName: string;
  birthdayDay: string;
  birthdayMonth: string;
  department: string;
  jobTitle: string;
  birthdayMessage: string;
  active: boolean;
}

/** Primeiro nome, para sugerir o "nome de exibição". */
export function suggestDisplayName(fullName: string): string {
  return clean(fullName).split(" ")[0] ?? "";
}

/**
 * Sem ano de nascimento: só dia e mês. 29/02 é aceito (comemorado em 28/02
 * nos anos não bissextos). Avatar e foto são tratados à parte (Blobs).
 */
export function validateCollaborator(
  d: CollaboratorDraft,
  previous?: Collaborator,
): ValidationResult<CreateInput<Collaborator>> {
  const errors: FieldErrors = {};
  const fullName = clean(d.fullName);
  if (!fullName) errors.fullName = "Informe o nome completo.";
  else if (fullName.length > 120) errors.fullName = "Máximo de 120 caracteres.";
  const displayName = clean(d.displayName) || suggestDisplayName(fullName);
  if (!displayName) errors.displayName = "Informe o nome de exibição.";
  else if (displayName.length > 30) errors.displayName = "Máximo de 30 caracteres (aparece grande na tela).";
  const month = parseInt(d.birthdayMonth, 10);
  const day = parseInt(d.birthdayDay, 10);
  if (!(month >= 1 && month <= 12)) errors.birthdayMonth = "Escolha o mês.";
  // 2024 é bissexto: aceita 29/02.
  else if (!(day >= 1 && day <= daysInMonth(2024, month))) errors.birthdayDay = "Dia inválido para este mês.";
  const department = clean(d.department);
  if (!department) errors.department = "Informe o setor.";
  const message = cleanMultiline(d.birthdayMessage);
  if (message && message.length > 200) errors.birthdayMessage = "Máximo de 200 caracteres.";

  return result(errors, {
    fullName,
    displayName,
    birthdayDay: day,
    birthdayMonth: month,
    department,
    jobTitle: optional(d.jobTitle),
    birthdayMessage: message,
    avatarId: previous?.avatarId,
    animatedAvatar: previous?.animatedAvatar,
    referencePhotoId: previous?.referencePhotoId,
    active: d.active,
  });
}
