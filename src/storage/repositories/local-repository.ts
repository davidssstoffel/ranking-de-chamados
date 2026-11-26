/**
 * Implementação de Repository sobre um StorageDriver local.
 * `clock` e `idFactory` são injetados para permitir testes determinísticos.
 */

import type { BaseEntity, EntityId } from "@/domain/types";
import { createId } from "@/lib/utils/id";
import {
  StorageError,
  type CreateInput,
  type Identified,
  type Repository,
  type SingletonRepository,
  type StorageDriver,
  type StoreName,
  type UpdateInput,
} from "../types";

export interface RepositoryDeps {
  clock: () => number;
  idFactory: () => string;
}

export const defaultDeps: RepositoryDeps = {
  clock: () => Date.now(),
  idFactory: createId,
};

export class LocalRepository<T extends BaseEntity> implements Repository<T> {
  constructor(
    private readonly driver: StorageDriver,
    private readonly storeName: StoreName,
    private readonly deps: RepositoryDeps = defaultDeps,
  ) {}

  list(): Promise<T[]> {
    return this.driver.getAll<T>(this.storeName);
  }

  get(id: EntityId): Promise<T | undefined> {
    return this.driver.get<T>(this.storeName, id);
  }

  async create(input: CreateInput<T>): Promise<T> {
    const iso = new Date(this.deps.clock()).toISOString();
    const entity = {
      ...input,
      id: input.id || this.deps.idFactory(),
      createdAt: iso,
      updatedAt: iso,
    } as T;
    await this.driver.put(this.storeName, entity);
    return entity;
  }

  async update(id: EntityId, patch: UpdateInput<T>): Promise<T> {
    const existing = await this.get(id);
    if (!existing) throw new StorageError("not-found", "Registro não encontrado: " + id);
    const updated = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date(this.deps.clock()).toISOString(),
    } as T;
    await this.driver.put(this.storeName, updated);
    return updated;
  }

  remove(id: EntityId): Promise<void> {
    return this.driver.delete(this.storeName, id);
  }

  async replaceWhere(keep: (item: T) => boolean, add: T[]): Promise<void> {
    const all = await this.list();
    const next = all.filter(keep).concat(add);
    await this.driver.replaceAll({ [this.storeName]: next } as Partial<Record<StoreName, Identified[]>>);
  }
}

export class LocalSingletonRepository<T extends Identified> implements SingletonRepository<T> {
  constructor(
    private readonly driver: StorageDriver,
    private readonly storeName: StoreName,
    private readonly id: string,
  ) {}

  get(): Promise<T | undefined> {
    return this.driver.get<T>(this.storeName, this.id);
  }

  async save(value: T): Promise<T> {
    const v = { ...value, id: this.id } as T;
    await this.driver.put(this.storeName, v);
    return v;
  }

  clear(): Promise<void> {
    return this.driver.delete(this.storeName, this.id);
  }
}
