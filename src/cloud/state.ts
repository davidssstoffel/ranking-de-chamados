/**
 * Formato do "pacote" de dados guardado na nuvem (Vercel Blob, privado) e a
 * junção de alterações entre aparelhos.
 *
 * O pacote é um único JSON com tudo o que é cadastrado (colaboradores,
 * ranking, gamificação, configurações). NÃO entram:
 *  - os bytes das imagens (vão em arquivos separados, em partes);
 *  - estado local do aparelho (comemoração fechada).
 * Pacotes antigos com compromissos/Outlook continuam legíveis: esses campos
 * são simplesmente ignorados.
 *
 * Junção de 3 vias (base = o que este aparelho sincronizou da última vez):
 *  - mudou só aqui  → vale a versão daqui;
 *  - mudou só lá    → vale a versão da nuvem;
 *  - mudou nos dois → vale a mais recente (updatedAt); se um lado apagou e o
 *    outro editou, a edição vence (nada se perde por engano).
 */

import type {
  AppSettings,
  AvatarRecord,
  Absence,
  Collaborator,
  GamificationAudit,
  GamificationSettings,
  RankingEntry,
  RankingParticipant,
  RankingSettings,
} from "@/domain/types";

export const CLOUD_FORMAT = "smart-wall-calendar/nuvem";
/**
 * 2: ranking de chamados. 3: gamificação.
 * Aparelhos com versão antiga recusam o pacote (em vez de apagar o que não conhecem).
 */
export const CLOUD_VERSION = 3;

/** Metadados da imagem; os bytes ficam em `avatares/<id>/<parte>`. */
export type CloudAvatar = Omit<AvatarRecord, "blob"> & { parts: number };

export interface CloudState {
  format: typeof CLOUD_FORMAT;
  version: number;
  savedAt: string;
  collaborators: Collaborator[];
  avatars: CloudAvatar[];
  settings: AppSettings | null;
  rankingParticipants: RankingParticipant[];
  rankingEntries: RankingEntry[];
  rankingSettings: RankingSettings | null;
  gamificationSettings: GamificationSettings | null;
  absences: Absence[];
  gamificationAudit: GamificationAudit[];
}

export function emptyCloudState(nowIso: string): CloudState {
  return {
    format: CLOUD_FORMAT,
    version: CLOUD_VERSION,
    savedAt: nowIso,
    collaborators: [],
    avatars: [],
    settings: null,
    rankingParticipants: [],
    rankingEntries: [],
    rankingSettings: null,
    gamificationSettings: null,
    absences: [],
    gamificationAudit: [],
  };
}

/** Confere o formato recebido da nuvem (proteção contra arquivo corrompido). */
export function parseCloudState(text: string): CloudState {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw new Error("Os dados da nuvem estão corrompidos (JSON inválido).");
  }
  const s = v as Partial<CloudState>;
  if (!s || s.format !== CLOUD_FORMAT) throw new Error("Os dados da nuvem não são deste sistema.");
  if (typeof s.version !== "number" || s.version > CLOUD_VERSION) {
    throw new Error("Os dados da nuvem são de uma versão mais nova do sistema. Atualize esta página.");
  }
  const arr = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
  return {
    format: CLOUD_FORMAT,
    version: s.version,
    savedAt: typeof s.savedAt === "string" ? s.savedAt : "",
    collaborators: arr<Collaborator>(s.collaborators),
    avatars: arr<CloudAvatar>(s.avatars),
    settings: s.settings && typeof s.settings === "object" ? (s.settings as AppSettings) : null,
    rankingParticipants: arr<RankingParticipant>(s.rankingParticipants),
    rankingEntries: arr<RankingEntry>(s.rankingEntries),
    rankingSettings: s.rankingSettings && typeof s.rankingSettings === "object" ? (s.rankingSettings as RankingSettings) : null,
    gamificationSettings:
      s.gamificationSettings && typeof s.gamificationSettings === "object" ? (s.gamificationSettings as GamificationSettings) : null,
    absences: arr<Absence>(s.absences),
    gamificationAudit: arr<GamificationAudit>(s.gamificationAudit),
  };
}

// ---------------------------------------------------------------------------
// Junção de 3 vias
// ---------------------------------------------------------------------------

interface Identified {
  id: string;
}

/** "Assinatura" de uma versão: muda sempre que o registro muda. */
type Sig<T> = (item: T) => string;

const byUpdatedAt = <T extends { updatedAt: string }>(x: T) => x.updatedAt;

function toMap<T extends Identified>(list: T[] | undefined): Map<string, T> {
  const m = new Map<string, T>();
  if (list) for (const x of list) m.set(x.id, x);
  return m;
}

/**
 * Junta listas de registros. `newer(a, b)` decide quem vence quando os dois
 * lados mudaram; por padrão, o `updatedAt` maior (empate: o local).
 */
export function mergeRecords<T extends Identified>(
  base: T[] | undefined,
  local: T[],
  remote: T[],
  sig: Sig<T>,
  newer: (local: T, remote: T) => T = (l) => l,
): T[] {
  const b = toMap(base);
  const l = toMap(local);
  const r = toMap(remote);
  const ids: string[] = [];
  const seen = new Set<string>();
  // Ordem estável: primeiro a nuvem, depois os novos daqui.
  for (const m of [r, l, b]) m.forEach((_v, id) => !seen.has(id) && (seen.add(id), ids.push(id)));

  const out: T[] = [];
  for (const id of ids) {
    const bi = b.get(id);
    const li = l.get(id);
    const ri = r.get(id);
    const lChanged = li ? !bi || sig(li) !== sig(bi) : !!bi;
    const rChanged = ri ? !bi || sig(ri) !== sig(bi) : !!bi;
    let result: T | undefined;
    if (!lChanged) result = ri;
    else if (!rChanged) result = li;
    else if (li && ri) result = sig(li) === sig(ri) ? li : newer(li, ri);
    else result = li || ri; // um apagou, o outro editou: a edição vence
    if (result) out.push(result);
  }
  return out;
}

function newerByUpdatedAt<T extends { updatedAt: string }>(l: T, r: T): T {
  return r.updatedAt > l.updatedAt ? r : l;
}

/** Valor único (configurações). */
export function mergeValue<T>(base: T | null | undefined, local: T | null, remote: T | null, sig: (x: T) => string, newer?: (l: T, r: T) => T): T | null {
  const s = (x: T | null | undefined) => (x === null || x === undefined ? "∅" : sig(x));
  const lChanged = s(local) !== s(base);
  const rChanged = s(remote) !== s(base);
  if (!lChanged) return remote;
  if (!rChanged) return local;
  if (local !== null && remote !== null) return newer ? newer(local, remote) : local;
  return local !== null ? local : remote;
}

export function mergeStates(base: CloudState | null, local: CloudState, remote: CloudState, nowIso: string): CloudState {
  const b = base ?? undefined;
  return {
    format: CLOUD_FORMAT,
    version: CLOUD_VERSION,
    savedAt: nowIso,
    collaborators: mergeRecords(b?.collaborators, local.collaborators, remote.collaborators, byUpdatedAt, newerByUpdatedAt),
    // Imagens nunca mudam (trocar avatar cria outro registro): basta existir.
    avatars: mergeRecords(b?.avatars, local.avatars, remote.avatars, (a) => a.id),
    settings: mergeValue(b?.settings, local.settings, remote.settings, byUpdatedAt, newerByUpdatedAt),
    rankingParticipants: mergeRecords(b?.rankingParticipants, local.rankingParticipants, remote.rankingParticipants, byUpdatedAt, newerByUpdatedAt),
    // Lançamentos nunca mudam depois de criados: basta existir (soma sem perder nenhum).
    rankingEntries: mergeRecords(b?.rankingEntries, local.rankingEntries, remote.rankingEntries, (e) => e.id),
    rankingSettings: mergeValue(b?.rankingSettings, local.rankingSettings, remote.rankingSettings, byUpdatedAt, newerByUpdatedAt),
    gamificationSettings: mergeValue(b?.gamificationSettings, local.gamificationSettings, remote.gamificationSettings, byUpdatedAt, newerByUpdatedAt),
    absences: mergeRecords(b?.absences, local.absences, remote.absences, byUpdatedAt, newerByUpdatedAt),
    // Auditoria: registros imutáveis, nunca se perdem na junção.
    gamificationAudit: mergeRecords(b?.gamificationAudit, local.gamificationAudit, remote.gamificationAudit, (a) => a.id),
  };
}

/** Assinatura do conteúdo (ignora `savedAt`) para saber se algo mudou. */
export function stateSignature(s: CloudState): string {
  const sorted = <T extends Identified>(list: T[], sig: Sig<T>) =>
    list
      .map((x) => x.id + "=" + sig(x))
      .sort()
      .join("|");
  return [
    sorted(s.collaborators, byUpdatedAt),
    sorted(s.avatars, (a) => a.id + ":" + a.parts),
    s.settings ? s.settings.updatedAt : "∅",
    sorted(s.rankingParticipants, byUpdatedAt),
    sorted(s.rankingEntries, (e) => e.id),
    s.rankingSettings ? s.rankingSettings.updatedAt : "∅",
    s.gamificationSettings ? s.gamificationSettings.updatedAt : "∅",
    sorted(s.absences, byUpdatedAt),
    sorted(s.gamificationAudit, (a) => a.id),
  ].join("\n");
}

export function countRecords(s: CloudState): number {
  return (
    s.collaborators.length +
    s.rankingParticipants.length +
    s.rankingEntries.length +
    s.absences.length +
    s.gamificationAudit.length
  );
}
