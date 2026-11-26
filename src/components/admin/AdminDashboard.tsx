"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Cake, MonitorPlay, Trophy } from "lucide-react";
import { birthdaysOn, daysUntilBirthday, nextBirthdayDate } from "@/engines/birthdays";
import { standings, weekOf } from "@/engines/ranking";
import { useCollection } from "@/hooks/useCollection";
import { useRankingData } from "@/hooks/useRankingData";
import { now as clockNow } from "@/lib/time/clock";
import { dateKeyAt, parseDateKey } from "@/lib/time/zoned";
import { formatLongDate, formatWeekday } from "@/lib/time/format-ptbr";
import { cx } from "@/components/ui/styles";
import { PageHeader } from "./AdminShell";
import { StorageStatusCard } from "./StorageStatusCard";
import { CloudCard } from "@/components/cloud/CloudCard";

function Stat({ label, value, sub, href }: { label: string; value: string | number; sub?: string; href: string }) {
  return (
    <Link href={href} className="card block p-4 active:bg-surface-2">
      <div className="text-sm text-muted">{label}</div>
      <div className={cx("tabular mt-1 truncate text-4xl font-semibold")}>{value}</div>
      {sub && <div className="mt-1 text-sm text-muted">{sub}</div>}
    </Link>
  );
}

function ddmm(key: string): string {
  const d = parseDateKey(key);
  return String(d.day).padStart(2, "0") + "/" + String(d.month).padStart(2, "0");
}

export function AdminDashboard() {
  const people = useCollection("collaborators");
  const ranking = useRankingData();
  const timeZone = people.settings?.timeZone ?? "America/Sao_Paulo";
  const now = clockNow();
  const today = dateKeyAt(now, timeZone);

  const s = useMemo(() => {
    const active = people.items.filter((c) => c.active);
    const todayBdays = birthdaysOn(active, today);
    const upcoming = active
      .map((c) => ({ c, days: daysUntilBirthday(c, today), date: nextBirthdayDate(c, today) }))
      .filter((x) => x.days > 0 && x.days <= 30)
      .sort((a, b) => a.days - b.days);
    let leader: { name: string; count: number } | null = null;
    let total = 0;
    let participants = 0;
    if (ranking) {
      const list = standings(ranking.participants, ranking.entries, weekOf(now, timeZone).key, today, timeZone, ranking.game.tieBreak);
      participants = list.length;
      total = list.reduce((n, x) => n + x.count, 0);
      if (list[0] && list[0].count > 0) leader = { name: list[0].participant.name, count: list[0].count };
    }
    return { todayBdays, upcoming, leader, total, participants };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people.items, ranking, today, timeZone]);

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={formatWeekday(today) + ", " + formatLongDate(today)}
        actions={
          <Link href="/painel/" className="inline-flex h-11 items-center rounded-xl bg-accent px-4 font-medium text-bg">
            <MonitorPlay className="mr-2 h-5 w-5" aria-hidden />
            Abrir painel
          </Link>
        }
      />

      <div className="mb-6">
        <CloudCard />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat label="Líder da semana" value={s.leader ? s.leader.name : "—"} sub={s.leader ? s.leader.count + " chamados" : "ninguém pontuou ainda"} href="/admin/ranking/" />
        <Stat label="Chamados na semana" value={s.total} sub={s.participants + " participantes"} href="/admin/ranking/" />
        <Stat label="Aniversariantes hoje" value={s.todayBdays.length} sub={s.upcoming.length + " nos próximos 30 dias"} href="/admin/colaboradores/?aba=aniversarios" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="card p-5">
          <h2 className="flex items-center text-xl font-semibold">
            <Cake className="mr-2 h-5 w-5 text-accent" aria-hidden />
            Próximos aniversários
          </h2>
          {s.todayBdays.length === 0 && s.upcoming.length === 0 ? (
            <p className="mt-3 text-muted">Nenhum aniversário nos próximos 30 dias.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border/50">
              {s.todayBdays.map((c) => (
                <li key={c.id} className="flex items-center py-2">
                  <span className="tabular mr-3 w-24 flex-none font-semibold text-accent">Hoje</span>
                  <span className="truncate">{c.displayName}</span>
                </li>
              ))}
              {s.upcoming.slice(0, 8).map(({ c, date, days }) => (
                <li key={c.id} className="flex items-center py-2">
                  <span className="tabular mr-3 w-24 flex-none text-muted">{ddmm(date)}</span>
                  <span className="flex-1 truncate">{c.displayName}</span>
                  <span className="text-sm text-muted">em {days} {days === 1 ? "dia" : "dias"}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex flex-wrap text-sm">
            <Link href="/admin/colaboradores/?aba=aniversarios" className="mr-4 text-accent">Ver aniversários</Link>
            <Link href="/admin/ranking/" className="inline-flex items-center text-accent">
              <Trophy className="mr-1 h-4 w-4" />
              Ranking
            </Link>
          </div>
        </section>
        <StorageStatusCard />
      </div>
    </>
  );
}
