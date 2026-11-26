/**
 * Gravação e remoção de imagens (avatares e fotos de referência) no IndexedDB.
 * Erros de cota viram StorageError("quota") com mensagem em português.
 */

import type { AvatarRecord, EntityId, StoredMime } from "@/domain/types";
import type { ProcessedImage } from "@/lib/image/avatar";
import { getStorage } from "@/storage";

export async function saveImage(
  collaboratorId: EntityId,
  kind: AvatarRecord["kind"],
  image: ProcessedImage,
): Promise<AvatarRecord> {
  const { store } = await getStorage();
  return store.avatars.create({
    collaboratorId,
    kind,
    mimeType: image.mimeType,
    width: image.width,
    height: image.height,
    sizeBytes: image.blob.size,
    blob: image.blob,
  });
}

export async function deleteImage(id: EntityId | undefined): Promise<void> {
  if (!id) return;
  const { store } = await getStorage();
  await store.avatars.remove(id);
}

/** Guarda o arquivo animado original (sem recompressão, preserva a animação). */
export async function saveAnimated(
  collaboratorId: EntityId,
  file: Blob,
  mimeType: StoredMime,
  width: number,
  height: number,
): Promise<AvatarRecord> {
  const { store } = await getStorage();
  return store.avatars.create({
    collaboratorId,
    kind: "animado",
    mimeType,
    width,
    height,
    sizeBytes: file.size,
    blob: file,
  });
}

/** Remove todas as imagens de um colaborador (ao excluí-lo). */
export async function deleteImagesOf(collaboratorId: EntityId): Promise<void> {
  const { store } = await getStorage();
  const all = await store.avatars.list();
  for (const a of all) if (a.collaboratorId === collaboratorId) await store.avatars.remove(a.id);
}

/** Total ocupado pelas imagens (para informar no /admin). */
export async function imagesUsage(): Promise<{ count: number; bytes: number }> {
  const { store } = await getStorage();
  const all = await store.avatars.list();
  let bytes = 0;
  for (const a of all) bytes += a.sizeBytes || 0;
  return { count: all.length, bytes };
}
