"use client";

import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import type { AchievementDef, RankingParticipant } from "@/domain/types";
import { RARITY_COLOR, RARITY_LABEL, RARITY_ORDER, levelIcon, levelRarity, levelTitle } from "@/config/gamification";
import { achievementStatus, type GamificationResult, type ParticipantGame } from "@/engines/gamification";
import type { Standing } from "@/engines/ranking";
import { cx } from "@/components/ui/styles";
import { RankAvatar } from "@/components/ranking/RankingScreen";
import { AchievementIcon } from "./AchievementIcon";

type Tab = "geral" | "emblemas" | "galeria" | "historico";
const TABS: Array<[Tab, string]> = [
  ["geral", "Visão geral"],
  ["emblemas", "Emblemas diários"],
  ["galeria", "Galeria de medalhas"],
  ["historico", "Histórico"],
];

function fmt(at: number, tz: string, withTime = true): string {
  return new Date(at).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: tz,
  });
}

/** Critério legível, com os números atuais da regra. */
export function criterion(def: AchievementDef): string {
  return def.description;
}

const STATUS_LABEL = { ativa: "Ativa", inativa: "Conquistada, mas inativa", conquistada: "Conquistada", bloqueada: "Bloqueada" } as const;

/**
 * Perfil do participante (abre ao tocar na foto no ranking).
 * 4 abas: visão geral, emblemas diários, galeria de medalhas, histórico.
 */
export function ProfileModal({
  participant,
  src,
  game,
  result,
  standing,
  leaderCount,
  timeZone,
  onClose,
}: {
  participant: RankingParticipant;
  src?: string;
  game: ParticipantGame;
  result: GamificationResult;
  standing?: Standing;
  leaderCount: number;
  timeZone: string;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>("geral");
  const [detail, setDetail] = useState<AchievementDef | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    // Fecha sozinho depois de 2 min (painel de parede não pode ficar preso).
    const t = setTimeout(onClose, 2 * 60 * 1000);
    return () => {
      document.removeEventListener("keydown", onKey);
      clearTimeout(t);
    };
  }, [onClose]);

  const byRarity = (a: AchievementDef, b: AchievementDef) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity);
  const emblems = useMemo(() => result.catalog.filter((d) => d.kind === "emblema"), [result.catalog]);
  const medals = useMemo(() => result.catalog.filter((d) => d.kind !== "emblema").sort((a, b) => {
    const ga = game.summaries.has(a.id) ? 0 : 1;
    const gb = game.summaries.has(b.id) ? 0 : 1;
    return ga - gb || byRarity(a, b);
  }), [result.catalog, game]);
  const conquered = medals.filter((d) => game.summaries.has(d.id));

  const next = Math.min(10, game.level + 1);
  const myCount = standing ? standing.count : 0;
  const isLeader = !!standing && standing.position === 1 && myCount > 0;
  const progress = leaderCount > 0 ? Math.min(1, myCount / leaderCount) : 0;
  const lc = RARITY_COLOR[levelRarity(game.level)];

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  const Detail = detail && (
    <div className="mt-4 flex items-start rounded-2xl border border-border/60 bg-surface-2 p-4" data-detalhe>
      <AchievementIcon def={detail} size={64} locked={!game.summaries.has(detail.id)} inactive={achievementStatus(detail, game) === "inativa"} />
      <div className="ml-4 min-w-0 flex-1">
        <div className="flex flex-wrap items-center">
          <b className="mr-2 text-xl">{detail.name}</b>
          <span className="rounded-full px-2 py-0.5 text-sm font-semibold" style={{ color: RARITY_COLOR[detail.rarity], border: "1px solid " + RARITY_COLOR[detail.rarity] }}>
            {RARITY_LABEL[detail.rarity]}
          </span>
          {detail.negative && <span className="ml-2 text-sm text-muted">humorística</span>}
        </div>
        <p className="mt-1 text-base">{criterion(detail)}</p>
        {(() => {
          const s = game.summaries.get(detail.id);
          const st = achievementStatus(detail, game);
          return (
            <p className="mt-1 text-sm text-muted">
              Status: <b className="text-fg">{STATUS_LABEL[st]}</b>
              {s && (
                <>
                  {" "}· {s.count}× · primeira em {fmt(s.first, timeZone)}
                  {s.count > 1 ? " · última em " + fmt(s.last, timeZone) : ""}
                </>
              )}
            </p>
          );
        })()}
      </div>
      <button type="button" onClick={() => setDetail(null)} aria-label="Fechar detalhes" className="ml-2 flex h-10 w-10 items-center justify-center rounded-full text-muted">
        <X className="h-5 w-5" />
      </button>
    </div>
  );

  const Grid = ({ list }: { list: AchievementDef[] }) => (
    <ul className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(8.5rem, 1fr))" }}>
      {list.map((d) => {
        const s = game.summaries.get(d.id);
        const st = achievementStatus(d, game);
        return (
          <li key={d.id}>
            <button
              type="button"
              onClick={() => setDetail(d)}
              title={d.name + " — " + d.description}
              className={cx("flex w-full flex-col items-center rounded-2xl border px-2 py-3 text-center active:opacity-70", detail && detail.id === d.id ? "border-accent" : "border-border/50")}
              data-conquista={d.id}
              data-status={st}
            >
              <AchievementIcon def={d} size={52} locked={!s} inactive={st === "inativa"} count={s ? s.count : undefined} />
              <span className={cx("mt-2 text-sm font-semibold leading-tight", !s && "text-muted")}>{d.name}</span>
              {s ? (
                <span className="text-xs text-muted">{s.count > 1 ? s.count + "× · " : ""}{fmt(s.last, timeZone, false)}</span>
              ) : (
                <span className="text-xs leading-tight text-muted">🔒 {d.description}</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div
      className="animate-fade-in fixed bottom-0 left-0 right-0 top-0 z-40 flex items-center justify-center bg-bg/80 p-3 sm:p-6"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      onPointerDown={stop}
      onPointerUp={stop}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={"Perfil de " + participant.name}
        className="flex max-h-full w-full max-w-[60rem] flex-col overflow-hidden rounded-3xl border border-border bg-surface"
        onClick={stop}
        data-perfil
      >
        {/* Cabeçalho */}
        <div className="flex items-center border-b border-border/50 px-5 pb-3 pt-4">
          <div className="relative">
            <RankAvatar participant={participant} src={src} size={64} ring={lc} />
            <span className="absolute text-2xl" style={{ right: -8, bottom: -6 }} aria-hidden>
              {levelIcon(game.level)}
            </span>
          </div>
          <div className="ml-4 min-w-0 flex-1">
            <h2 className="truncate text-2xl font-bold">{participant.name}</h2>
            <p className="text-base" style={{ color: lc }}>
              Nível {game.level} · {levelTitle(game.level)}
              {game.lastWeekChampion && <span className="ml-2 text-fg">🏆 campeão da semana passada</span>}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-12 w-12 flex-none items-center justify-center rounded-full text-muted active:bg-surface-2">
            <X className="h-7 w-7" />
          </button>
        </div>
        <div className="flex overflow-x-auto border-b border-border/50 px-3" role="tablist">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => {
                setTab(id);
                setDetail(null);
              }}
              className={cx("flex-none whitespace-nowrap border-b-2 px-4 py-3 text-base font-semibold", tab === id ? "border-accent text-accent" : "border-transparent text-muted")}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {tab === "geral" && (
            <div>
              <div className="rounded-2xl border border-border/50 p-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-base font-semibold">
                    Próximo nível: {next} · {levelTitle(next)} {levelIcon(next)}
                  </span>
                  <span className="text-sm text-muted">maior nível alcançado: {game.maxLevel}</span>
                </div>
                <div className="mt-2 h-3 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full" style={{ width: Math.round(progress * 100) + "%", backgroundColor: lc }} data-progresso={Math.round(progress * 100)} />
                </div>
                <p className="mt-1.5 text-sm text-muted">
                  {game.level >= 10
                    ? "Nível máximo! Continue vencendo para manter."
                    : isLeader
                      ? "Liderando a semana: se terminar em 1º, sobe para o nível " + next + "."
                      : "Para subir: vencer esta semana. Agora: " + myCount + " chamados (líder: " + leaderCount + ")."}
                  {game.weeksWithoutWin >= 1 && game.level > 0 ? " Semanas sem vencer: " + game.weeksWithoutWin + "." : ""}
                </p>
              </div>
              <dl className="mt-4 grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(11.5rem, 1fr))" }}>
                {[
                  ["Chamados fechados", String(game.closed)],
                  ["Rejeitados", String(game.rejected)],
                  ["Aprovação", game.approval === null ? "—" : Math.round(game.approval * 100) + "%"],
                  ["Vitórias semanais", String(game.totalWins)],
                  ["Sequência atual", game.streak + (game.streak === 1 ? " vitória" : " vitórias")],
                  ["Recorde seguido", String(game.bestStreak)],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-2xl bg-surface-2 px-4 py-3">
                    <dt className="text-sm text-muted">{k}</dt>
                    <dd className="tabular text-2xl font-bold" data-estat={k}>
                      {v}
                    </dd>
                  </div>
                ))}
              </dl>
              <h3 className="mb-2 mt-5 text-lg font-semibold">Emblemas de hoje</h3>
              {game.todayBadges.length === 0 ? (
                <p className="text-muted">Nenhum emblema hoje ainda.</p>
              ) : (
                <div className="flex flex-wrap">
                  {game.todayBadges.map((id) => {
                    const d = result.byId.get(id)!;
                    return (
                      <button key={id} type="button" onClick={() => setDetail(d)} className="mb-2 mr-3 flex items-center rounded-full bg-surface-2 py-1 pl-1 pr-3">
                        <AchievementIcon def={d} size={36} />
                        <span className="ml-2 text-base font-semibold">{d.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              <h3 className="mb-2 mt-4 text-lg font-semibold">Medalhas ({conquered.length})</h3>
              {conquered.length === 0 ? (
                <p className="text-muted">Nenhuma medalha ainda.</p>
              ) : (
                <div className="flex flex-wrap">
                  {conquered.map((d) => (
                    <button key={d.id} type="button" onClick={() => setDetail(d)} className="mb-2 mr-2" title={d.name}>
                      <AchievementIcon def={d} size={46} count={game.summaries.get(d.id)!.count} inactive={achievementStatus(d, game) === "inativa"} />
                    </button>
                  ))}
                </div>
              )}
              {Detail}
            </div>
          )}

          {tab === "emblemas" && (
            <div>
              <p className="mb-3 text-sm text-muted">Emblemas ganhos ao longo do dia. Reiniciam a cada dia; aqui fica quantas vezes cada um saiu.</p>
              <Grid list={emblems} />
              {Detail}
            </div>
          )}

          {tab === "galeria" && (
            <div>
              <div className="mb-3 flex flex-wrap text-sm">
                {RARITY_ORDER.map((r) => (
                  <span key={r} className="mb-1 mr-3 flex items-center">
                    <span className="mr-1 inline-block h-3 w-3 rounded-full" style={{ backgroundColor: RARITY_COLOR[r] }} />
                    {RARITY_LABEL[r]}
                  </span>
                ))}
              </div>
              <Grid list={medals} />
              {Detail}
            </div>
          )}

          {tab === "historico" && (
            <div>
              {game.occurrences.length === 0 ? (
                <p className="text-muted">Nenhuma conquista ainda.</p>
              ) : (
                <ol>
                  {game.occurrences
                    .slice()
                    .reverse()
                    .slice(0, 150)
                    .map((o) => {
                      const d = result.byId.get(o.achievementId)!;
                      return (
                        <li key={o.key} className="flex items-center border-b border-border/40 py-2 last:border-b-0">
                          <AchievementIcon def={d} size={36} />
                          <span className="ml-3 min-w-0 flex-1">
                            <b>{d.name}</b>
                            {o.manual && <span className="ml-2 text-sm text-muted">(concedida pelo administrador)</span>}
                            <span className="block truncate text-sm text-muted">{d.description}</span>
                          </span>
                          <span className="tabular ml-3 flex-none text-sm text-muted">{fmt(o.at, timeZone)}</span>
                        </li>
                      );
                    })}
                </ol>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
