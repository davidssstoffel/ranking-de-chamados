/** Dados fictícios do ranking (modo demonstração, só em memória). */
import type { RankingEntry } from "@/domain/types";
import type { DataStore } from "@/storage/types";
import { DEFAULT_PARTICIPANT_COLORS, weekOf } from "@/engines/ranking";

const PEOPLE: Array<[string, number]> = [
  ["Ana", 45],
  ["Bruno", 38],
  ["Carla", 31],
  ["Diego", 24],
  ["Elisa", 18],
];

export async function seedRankingDemo(store: DataStore, now: number, timeZone: string): Promise<void> {
  const week = weekOf(now, timeZone);
  const weekStart = week.resetsAt - 7 * 86400000 + 3600000; // ~sábado 00:00
  const entries: RankingEntry[] = [];
  const span = Math.max(1, now - weekStart);
  for (let i = 0; i < PEOPLE.length; i++) {
    const [name, total] = PEOPLE[i]!;
    const p = await store.rankingParticipants.create({
      name,
      color: DEFAULT_PARTICIPANT_COLORS[i % DEFAULT_PARTICIPANT_COLORS.length]!,
      active: true,
      sortOrder: i,
    });
    // Espalha os chamados entre o início da semana e agora.
    for (let k = 0; k < total; k++) {
      const when = new Date(weekStart + Math.floor((span * (k + 1)) / (total + 1)) - i * 60000).toISOString();
      entries.push({ id: p.id + "-" + k, participantId: p.id, weekKey: week.key, delta: 1, createdAt: when, updatedAt: when });
    }
  }
  await store.rankingEntries.replaceWhere(() => false, entries);
}
