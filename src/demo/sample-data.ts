/**
 * Dados de DEMONSTRAÇÃO: colaboradores fictícios com aniversários relativos a
 * "hoje" (um aniversariante no dia, outros nos próximos dias). Nada aqui é
 * gravado no IndexedDB: só o modo `?demo=1` usa este gerador.
 */

import type { Collaborator } from "@/domain/types";
import type { CreateInput, DataStore } from "@/storage/types";
import { addDays, dateKeyAt, parseDateKey } from "@/lib/time/zoned";

export interface DemoSeed {
  collaborators: CreateInput<Collaborator>[];
}

export function buildDemoSeed(now: number, timeZone: string): DemoSeed {
  const today = dateKeyAt(now, timeZone);
  const d = (deltaDays: number) => addDays(today, deltaDays);
  const md = (deltaDays: number) => {
    const k = parseDateKey(d(deltaDays));
    return { birthdayMonth: k.month, birthdayDay: k.day };
  };

  const collaborators: CreateInput<Collaborator>[] = [
    {
      fullName: "Mariana Costa Ribeiro",
      displayName: "Mariana",
      ...md(0),
      department: "Marketing",
      jobTitle: "Analista de comunicação",
      birthdayMessage: "Que seu dia seja tão incrível quanto você!",
      active: true,
    },
    { fullName: "Rafael Lima Souza", displayName: "Rafael", ...md(1), department: "TI", active: true },
    { fullName: "Juliana Alves", displayName: "Juliana", ...md(5), department: "Financeiro", active: true },
    { fullName: "Pedro Henrique Santos", displayName: "Pedro", ...md(12), department: "Recursos Humanos", active: true },
    { fullName: "Carla Mendes", displayName: "Carla", ...md(-6), department: "Atendimento", active: true },
    { fullName: "Lucas Ferreira", displayName: "Lucas", ...md(2), department: "Compras", active: false },
  ];

  return { collaborators };
}

export async function seedDemoData(store: DataStore, now: number, timeZone: string): Promise<void> {
  const seed = buildDemoSeed(now, timeZone);
  for (const c of seed.collaborators) await store.collaborators.create(c);
}
