/**
 * Ponte entre o banco local (IndexedDB) e o pacote da nuvem.
 *  - exportLocal: lê o que está no aparelho no formato do pacote;
 *  - applyToLocal: grava no aparelho o resultado da junção, preservando as
 *    imagens já baixadas.
 */

import type { AvatarRecord } from "@/domain/types";
import type { DataStore } from "@/storage/types";
import { notifyDataChanged } from "@/storage/events";
import { CLOUD_FORMAT, CLOUD_VERSION, type CloudAvatar, type CloudState } from "./state";

export const AVATAR_PART_BYTES = 3 * 1024 * 1024;

export function partsFor(size: number): number {
  return Math.max(1, Math.ceil(size / AVATAR_PART_BYTES));
}

export async function exportLocal(store: DataStore, nowIso: string): Promise<CloudState> {
  const [
    collaborators,
    avatars,
    settings,
    rankingParticipants,
    rankingEntries,
    rankingSettings,
    gamificationSettings,
    absences,
    gamificationAudit,
  ] = await Promise.all([
      store.collaborators.list(),
      store.avatars.list(),
      store.settings.get(),
      store.rankingParticipants.list(),
      store.rankingEntries.list(),
      store.rankingSettings.get(),
      store.gamificationSettings.get(),
      store.absences.list(),
      store.gamificationAudit.list(),
    ]);
  return {
    format: CLOUD_FORMAT,
    version: CLOUD_VERSION,
    savedAt: nowIso,
    collaborators,
    avatars: avatars.map((a) => {
      const { blob, ...meta } = a;
      return { ...meta, parts: partsFor(blob ? blob.size : a.sizeBytes) };
    }),
    settings: settings ?? null,
    rankingParticipants,
    rankingEntries,
    rankingSettings: rankingSettings ?? null,
    gamificationSettings: gamificationSettings ?? null,
    absences,
    gamificationAudit,
  };
}

/**
 * Grava o resultado da junção no aparelho.
 * `downloadAvatar` busca os bytes das imagens que este aparelho ainda não tem.
 */
export async function applyToLocal(
  store: DataStore,
  merged: CloudState,
  downloadAvatar: (a: CloudAvatar) => Promise<Blob | null>,
  _nowIso: string,
): Promise<{ downloaded: number; missing: number }> {
  // 1) Imagens: baixa as que faltam antes de trocar os registros.
  const localAvatars = await store.avatars.list();
  const have = new Set(localAvatars.map((a) => a.id));
  const keep = new Set(merged.avatars.map((a) => a.id));
  const toAdd: AvatarRecord[] = [];
  let missing = 0;
  for (const a of merged.avatars) {
    if (have.has(a.id)) continue;
    const blob = await downloadAvatar(a);
    if (!blob) {
      missing++;
      continue;
    }
    const { parts: _parts, ...meta } = a;
    toAdd.push({ ...meta, blob });
  }
  await store.avatars.replaceWhere((a) => keep.has(a.id), toAdd);

  // 2) Cadastros.
  await store.collaborators.replaceWhere(() => false, merged.collaborators);
  if (merged.settings) await store.settings.save(merged.settings);
  await store.rankingParticipants.replaceWhere(() => false, merged.rankingParticipants);
  await store.rankingEntries.replaceWhere(() => false, merged.rankingEntries);
  if (merged.rankingSettings) await store.rankingSettings.save(merged.rankingSettings);
  if (merged.gamificationSettings) await store.gamificationSettings.save(merged.gamificationSettings);
  await store.absences.replaceWhere(() => false, merged.absences);
  await store.gamificationAudit.replaceWhere(() => false, merged.gamificationAudit);

  notifyDataChanged();
  return { downloaded: toAdd.length, missing };
}

/** Bytes das imagens locais que precisam subir (ainda não estão na nuvem). */
export async function localAvatarBlob(store: DataStore, id: string): Promise<Blob | null> {
  const a = await store.avatars.get(id);
  return a && a.blob instanceof Blob ? a.blob : null;
}
