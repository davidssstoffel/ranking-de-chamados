/**
 * Contrato da camada de armazenamento.
 *
 * A aplicação NUNCA fala com IndexedDB diretamente: fala com `Repository`.
 * Hoje os repositórios usam um `StorageDriver` local (IndexedDB ou memória).
 * Para migrar para PostgreSQL basta escrever repositórios que implementem a
 * mesma interface chamando uma API HTTP (ver docs/ARQUITETURA.md, seção
 * "Migração para PostgreSQL") — telas e regras de negócio não mudam.
 */

import type {
  AppSettings,
  AvatarRecord,
  BaseEntity,
  CelebrationState,
  CloudBaseRecord,
  Collaborator,
  EntityId,
  Absence,
  GamificationAudit,
  GamificationSettings,
  RankingEntry,
  RankingParticipant,
  RankingSettings,
} from "@/domain/types";

export const STORE_NAMES = [
  "collaborators",
  "avatars",
  "settings",
  "meta",
  "rankingParticipants",
  "rankingEntries",
  "gamificationAbsences",
  "gamificationAudit",
] as const;

export type StoreName = (typeof STORE_NAMES)[number];

export type StorageErrorCode =
  | "unavailable" // IndexedDB inexistente ou bloqueado (modo privado, política)
  | "quota" // espaço esgotado
  | "blocked" // outra aba segurando versão antiga do banco
  | "timeout" // WebView não respondeu à abertura do banco
  | "not-found"
  | "invalid"
  | "unknown";

export class StorageError extends Error {
  readonly code: StorageErrorCode;
  readonly cause?: unknown;
  constructor(code: StorageErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = "StorageError";
    this.code = code;
    this.cause = cause;
  }
}

export interface Identified {
  id: string;
}

/** Operações de baixo nível sobre "tabelas" (object stores). */
export interface StorageDriver {
  readonly kind: "indexeddb" | "memory";
  getAll<T extends Identified>(store: StoreName): Promise<T[]>;
  get<T extends Identified>(store: StoreName, id: string): Promise<T | undefined>;
  put<T extends Identified>(store: StoreName, value: T): Promise<void>;
  delete(store: StoreName, id: string): Promise<void>;
  clear(store: StoreName): Promise<void>;
  /** Substitui todo o conteúdo de várias stores numa única transação atômica. */
  replaceAll(data: Partial<Record<StoreName, Identified[]>>): Promise<void>;
  close(): void;
}

export interface StorageStatus {
  kind: "indexeddb" | "memory";
  /** false = dados somem ao recarregar a página (modo memória). */
  durable: boolean;
  /** O navegador concedeu armazenamento persistente (não é limpo sob pressão). */
  persisted: boolean | null;
  /** Blobs podem ser gravados no IndexedDB (necessário para avatares). */
  supportsBlobs: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
  /** Motivo do fallback, quando houver. */
  warning?: string;
}

// ---------------------------------------------------------------------------
// Repositórios
// ---------------------------------------------------------------------------

export type CreateInput<T extends BaseEntity> = Omit<T, "id" | "createdAt" | "updatedAt"> & {
  id?: EntityId;
};
export type UpdateInput<T extends BaseEntity> = Partial<Omit<T, "id" | "createdAt" | "updatedAt">>;

export interface Repository<T extends BaseEntity> {
  list(): Promise<T[]>;
  get(id: EntityId): Promise<T | undefined>;
  create(input: CreateInput<T>): Promise<T>;
  update(id: EntityId, patch: UpdateInput<T>): Promise<T>;
  remove(id: EntityId): Promise<void>;
  /**
   * Substitui, numa única transação, os registros que NÃO passam em `keep`
   * pelos registros de `add` (já completos). Usado pela sincronização com a
   * nuvem.
   */
  replaceWhere(keep: (item: T) => boolean, add: T[]): Promise<void>;
}

/** Registro único (configurações, estado de comemoração). */
export interface SingletonRepository<T extends Identified> {
  get(): Promise<T | undefined>;
  save(value: T): Promise<T>;
  clear(): Promise<void>;
}

export interface DataStore {
  collaborators: Repository<Collaborator>;
  avatars: Repository<AvatarRecord>;
  settings: SingletonRepository<AppSettings>;
  celebration: SingletonRepository<CelebrationState>;
  cloudBase: SingletonRepository<CloudBaseRecord>;
  rankingParticipants: Repository<RankingParticipant>;
  rankingEntries: Repository<RankingEntry>;
  rankingSettings: SingletonRepository<RankingSettings>;
  gamificationSettings: SingletonRepository<GamificationSettings>;
  absences: Repository<Absence>;
  gamificationAudit: Repository<GamificationAudit>;
}
