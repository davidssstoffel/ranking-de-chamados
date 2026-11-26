"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Cake, PartyPopper, Settings2 } from "lucide-react";
import { daysUntilBirthday, nextBirthdayDate } from "@/engines/birthdays";
import { nextCelebrationToday } from "@/engines/celebration";
import { useCollection } from "@/hooks/useCollection";
import { useAvatarUrls } from "@/hooks/useAvatarUrls";
import { imagesUsage } from "@/services/avatars";
import { formatBytes } from "@/lib/image/avatar";
import { now as clockNow } from "@/lib/time/clock";
import { dateKeyAt, getZonedParts, parseDateKey } from "@/lib/time/zoned";
import { capitalize, formatClock, formatDayMonth, formatWeekday, MONTHS_LONG } from "@/lib/time/format-ptbr";
import { Avatar } from "@/components/ui/Avatar";
import { cx } from "@/components/ui/styles";
import { PageHeader } from "./AdminShell";

export function BirthdaysOverview() {
  const { items, loading, settings } = useCollection("collaborators");
  const timeZone = settings?.timeZone ?? "America/Sao_Paulo";
  const now = clockNow();
  const today = dateKeyAt(now, timeZone);
  const range = { startHour: settings?.celebrationStartHour ?? 0, endHour: settings?.celebrationEndHour ?? 23 };
  const [usage, setUsage] = useState<{ count: number; bytes: number } | null>(null);

  useEffect(() => {
    imagesUsage().then(setUsage).catch(() => setUsage(null));
  }, [items]);

  const active = useMemo(
    () =>
      items
        .filter((c) => c.active)
        .map((c) => ({ c, days: daysUntilBirthday(c, today), date: nextBirthdayDate(c, today) }))
        .sort((a, b) => a.days - b.days || a.c.displayName.localeCompare(b.c.displayName, "pt-BR")),
    [items, today],
  );
  const urls = useAvatarUrls(active.map((x) => x.c.avatarId));
  const todayList = active.filter((x) => x.days === 0);
  const soon = active.filter((x) => x.days > 0 && x.days <= 30);
  const byMonth = useMemo(() => {
    const months: { month: number; list: typeof active }[] = [];
    for (let m = 1; m <= 12; m++) {
      const list = active.filter((x) => x.c.birthdayMonth === m).sort((a, b) => a.c.birthdayDay - b.c.birthdayDay);
      if (list.length) months.push({ month: m, list });
    }
    return months;
  }, [active]);

  const next = nextCelebrationToday(items, now, timeZone, range);

  return (
    <>
      <PageHeader
        title="Aniversários"
        subtitle={loading ? "Carregando…" : active.length + " colaborador(es) ativo(s)" + (usage ? " · imagens: " + usage.count + " (" + formatBytes(usage.bytes) + ")" : "")}
      />

      <section className="card mb-6 p-5">
        <h2 className="flex items-center text-xl font-semibold">
          <PartyPopper className="mr-2 h-5 w-5 text-cat-evento" aria-hidden />
          Hoje
        </h2>
        {todayList.length === 0 ? (
          <p className="mt-2 text-muted">Nenhum aniversariante hoje.</p>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap">
              {todayList.map(({ c }) => (
                <div key={c.id} className="mb-3 mr-6 flex items-center">
                  <Avatar person={c} src={c.avatarId ? urls[c.avatarId] : undefined} className="h-16 w-16 text-xl" />
                  <div className="ml-3">
                    <div className="text-lg font-semibold">{c.displayName}</div>
                    <div className="text-sm text-muted">{c.department}</div>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-base text-muted">
              {next
                ? next <= now
                  ? "A comemoração está na tela agora."
                  : "Próxima comemoração em tela cheia às " + formatClock(getZonedParts(next, timeZone)) + "."
                : "As comemorações de hoje já terminaram (faixa configurada: " + range.startHour + ":00 às " + range.endHour + ":05)."}
            </p>
          </>
        )}
        <p className="mt-3 text-sm text-muted">
          Regra: no dia do aniversário, a tela comemorativa aparece por 5 minutos a cada hora cheia, entre {range.startHour}:00 e{" "}
          {range.endHour}:05.{" "}
          <Link href="/admin/configuracoes/" className="inline-flex items-center text-accent">
            <Settings2 className="mr-1 h-4 w-4" aria-hidden />
            Alterar horário
          </Link>
        </p>
      </section>

      <section className="card mb-6 p-5">
        <h2 className="flex items-center text-xl font-semibold">
          <Cake className="mr-2 h-5 w-5 text-accent" aria-hidden />
          Próximos 30 dias
        </h2>
        {soon.length === 0 ? (
          <p className="mt-2 text-muted">Nenhum aniversário nos próximos 30 dias.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border/50">
            {soon.map(({ c, days, date }) => (
              <li key={c.id} className="flex items-center py-2.5">
                <Avatar person={c} src={c.avatarId ? urls[c.avatarId] : undefined} className="h-11 w-11 text-sm" />
                <span className="ml-3 min-w-0 flex-1 truncate text-lg">{c.displayName} <span className="text-base text-muted">· {c.department}</span></span>
                <span className="tabular text-base text-muted">{formatWeekday(date)}, {formatDayMonth(parseDateKey(date).day, parseDateKey(date).month)}</span>
                <span className={cx("ml-3 w-24 text-right text-sm font-semibold", days === 1 ? "text-alert-60" : "text-muted")}>
                  {days === 1 ? "amanhã" : "em " + days + " dias"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-5">
        <h2 className="text-xl font-semibold">Por mês</h2>
        {byMonth.length === 0 ? (
          <p className="mt-2 text-muted">
            Nenhum colaborador ativo. <a href="/admin/colaboradores/" className="text-accent">Cadastrar colaboradores</a>
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {byMonth.map(({ month, list }) => (
              <div key={month} className="rounded-2xl border border-border/60 p-3">
                <h3 className="mb-1 font-semibold">{capitalize(MONTHS_LONG[month - 1]!)}</h3>
                <ul>
                  {list.map(({ c, days }) => (
                    <li key={c.id} className="flex items-center py-0.5 text-base">
                      <span className="tabular w-8 text-muted">{c.birthdayDay < 10 ? "0" + c.birthdayDay : c.birthdayDay}</span>
                      <span className={cx("truncate", days === 0 && "font-semibold text-cat-evento")}>{c.displayName}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
