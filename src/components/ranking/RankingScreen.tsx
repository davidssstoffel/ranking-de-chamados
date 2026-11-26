"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Crown, Flag, Rocket, TrendingDown, Trophy, X, XCircle, Zap } from "lucide-react";
import type { RankingParticipant } from "@/domain/types";
import { isCongratsTime, latestHighlights, moveHistory, standings, weekOf, type MoveEvent, type MoveKind, type Standing } from "@/engines/ranking";
import { participantAvatarId, type RankingData } from "@/hooks/useRankingData";
import { useAvatarUrls } from "@/hooks/useAvatarUrls";
import { useGamification } from "@/hooks/useGamification";
import { AchievementToasts, GameIndicators, TeamAchievementsDrawer } from "@/components/gamification/GameBits";
import { ProfileModal } from "@/components/gamification/ProfileModal";
import { useNowMinute } from "@/lib/time/useNow";
import { dateKeyAt, parseDateKey, weekdayOfKey } from "@/lib/time/zoned";
import { cx } from "@/components/ui/styles";
import { Confetti } from "@/components/painel/Confetti";

export const MEDAL = ["#fbbf24", "#cbd5e1", "#d97706"] as const;
const MEDAL_SOFT = ["rgba(251,191,36,0.14)", "rgba(203,213,225,0.10)", "rgba(217,119,6,0.12)"] as const;

function shortDate(key: string): string {
  const d = parseDateKey(key);
  return String(d.day).padStart(2, "0") + "/" + String(d.month).padStart(2, "0");
}

function untilReset(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000));
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d > 0) return d + " d " + String(h).padStart(2, "0") + " h";
  if (h > 0) return h + " h " + String(m).padStart(2, "0") + " min";
  return m + " min";
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts.length > 1 ? parts[parts.length - 1]![0] : parts[0]?.[1] || "")).toUpperCase();
}

/** Avatar redondo: foto, ou iniciais na cor do participante. */
export function RankAvatar({
  participant,
  src,
  size,
  ring,
  className,
}: {
  participant: RankingParticipant;
  src?: string;
  size: number;
  ring?: string;
  className?: string;
}) {
  const style: React.CSSProperties = {
    width: size,
    height: size,
    borderWidth: ring ? Math.max(3, Math.round(size / 22)) : 0,
    borderStyle: "solid",
    borderColor: ring || "transparent",
  };
  if (src && participant.photoStyle === "recorte") {
    // Foto sem fundo em tamanho pequeno: dentro de um círculo na cor da pessoa, mostrando o rosto.
    return (
      <div className={cx("flex-none overflow-hidden rounded-full", className)} style={{ ...style, backgroundColor: participant.color }}>
        <img src={src} alt={participant.name} className="h-full w-full object-cover object-top" />
      </div>
    );
  }
  if (src) {
    return <img src={src} alt={participant.name} className={cx("flex-none rounded-full object-cover", className)} style={style} />;
  }
  return (
    <div
      className={cx("flex flex-none items-center justify-center rounded-full font-bold text-bg", className)}
      style={{ ...style, backgroundColor: participant.color, fontSize: Math.round(size * 0.36) }}
      aria-label={participant.name}
    >
      {initials(participant.name)}
    </div>
  );
}

/**
 * Avatar da lista abaixo do pódio. Foto PNG sem fundo: aparece inteira (sem
 * cortar), sem círculo, sem borda e sem cor de fundo. Sem recorte: avatar
 * redondo, também sem borda.
 */
function ListAvatar({ participant, src, size }: { participant: RankingParticipant; src?: string; size: number }) {
  if (src && participant.photoStyle === "recorte") {
    return (
      <img
        src={src}
        alt={participant.name}
        className="block object-contain object-bottom"
        style={{ width: size, height: size }}
        data-avatar-lista="recorte"
      />
    );
  }
  return <RankAvatar participant={participant} src={src} size={Math.round(size * 0.86)} />;
}

/**
 * Foto do pódio: com foto PNG sem fundo, a pessoa aparece solta (sem círculo,
 * sem borda), em pé sobre o pódio. Sem recorte: avatar redondo com a medalha.
 */
function PodiumPhoto({ participant, src, place, height }: { participant: RankingParticipant; src?: string; place: number; height: number }) {
  if (src && participant.photoStyle === "recorte") {
    return (
      <img
        src={src}
        alt={participant.name}
        className={cx("block w-auto max-w-full object-contain object-bottom", place === 0 && "animate-pop-in")}
        style={{ height }}
      />
    );
  }
  const size = Math.round(height * 0.82);
  return (
    <div className="relative" style={{ marginTop: height - size }}>
      <RankAvatar participant={participant} src={src} size={size} ring={MEDAL[place]} className={place === 0 ? "animate-pop-in" : ""} />
      <span
        className="absolute flex items-center justify-center rounded-full font-bold text-bg"
        style={{
          right: -2,
          bottom: -2,
          width: place === 0 ? 40 : 34,
          height: place === 0 ? 40 : 34,
          fontSize: place === 0 ? 20 : 17,
          backgroundColor: MEDAL[place],
          border: "3px solid rgb(var(--bg))",
        }}
      >
        {place + 1}
      </span>
    </div>
  );
}

const MOVE_ICON: Record<MoveKind, { Icon: typeof Crown; color: string }> = {
  lideranca: { Icon: Crown, color: "#fbbf24" },
  subiu: { Icon: Rocket, color: "rgb(var(--ok))" },
  caiu: { Icon: TrendingDown, color: "rgb(var(--alert-30))" },
  desceu: { Icon: TrendingDown, color: "rgb(var(--alert-30))" },
  abriu: { Icon: Flag, color: "rgb(var(--accent))" },
  rejeitado: { Icon: XCircle, color: "rgb(var(--alert-15))" },
};

function capitalize(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const WEEKDAY_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function eventTime(at: number, today: string, tz: string): string {
  const hm = new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: tz });
  const day = dateKeyAt(at, tz);
  return day === today ? hm : WEEKDAY_SHORT[weekdayOfKey(day)] + " " + hm;
}

/** Painel "Ultrapassagens" (abre pelo botão do cabeçalho): tudo o que aconteceu na semana. */
function MovesDrawer({ events, today, tz, onClose }: { events: MoveEvent[]; today: string; tz: string; onClose: () => void }) {
  return (
    <div
      className="animate-fade-in absolute bottom-0 left-0 right-0 top-0 z-30 flex items-start justify-end bg-bg/70 p-5"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      role="presentation"
    >
      <section
        className="card flex max-h-full w-[30rem] flex-col px-5 py-4"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Ultrapassagens da semana"
        data-feed
      >
        <div className="flex items-center">
          <Zap className="mr-2 h-6 w-6" style={{ color: MEDAL[0] }} aria-hidden />
          <h2 className="flex-1 text-2xl font-semibold">Ultrapassagens da semana</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-12 w-12 items-center justify-center rounded-full text-muted active:bg-surface-2">
            <X className="h-7 w-7" />
          </button>
        </div>
        {events.length === 0 ? (
          <p className="mt-3 text-lg text-muted">Nenhuma mudança de posição ainda nesta semana.</p>
        ) : (
          <ol className="mt-2 min-h-0 flex-1 overflow-y-auto">
            {events.slice(0, 40).map((ev) => {
              const { Icon, color } = MOVE_ICON[ev.kind];
              return (
                <li key={ev.id} className="flex items-start border-b border-border/40 py-2.5 last:border-b-0">
                  <Icon className="mr-3 mt-0.5 h-6 w-6 flex-none" style={{ color }} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="text-lg leading-snug">{ev.text}</p>
                    <p className="tabular text-sm text-muted">{eventTime(ev.at, today, tz)}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}

/** Mostra em destaque, por alguns segundos, uma ultrapassagem que acabou de acontecer. */
const FRESH_MS = 15 * 60 * 1000;
const BANNER_MS = 12 * 1000;

function useFreshMove(events: MoveEvent[], now: number): MoveEvent | null {
  const seen = useRef<string | null>(null);
  const [shown, setShown] = useState<MoveEvent | null>(null);
  const newest = events.find((e) => e.kind === "lideranca" || e.kind === "subiu") || null;
  useEffect(() => {
    if (!newest) return;
    if (seen.current === null) {
      // Primeira carga: só mostra se aconteceu há pouco.
      seen.current = newest.id;
      if (now - newest.at > FRESH_MS) return;
    } else if (seen.current === newest.id) return;
    seen.current = newest.id;
    setShown(newest);
    const t = setTimeout(() => setShown(null), BANNER_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newest ? newest.id : ""]);
  return shown;
}

interface Props {
  data: RankingData;
  reducedMotion?: boolean;
}

function RankingScreenImpl({ data, reducedMotion }: Props) {
  const nowMinute = useNowMinute();
  const now = nowMinute || Date.now();
  const tz = data.timeZone;
  const week = weekOf(now, tz);
  const today = dateKeyAt(now, tz);
  const list = useMemo(
    () => standings(data.participants, data.entries, week.key, today, tz, data.game.tieBreak),
    [data.participants, data.entries, week.key, today, tz, data.game.tieBreak],
  );
  const events = useMemo(() => moveHistory(data.participants, data.entries, week.key), [data.participants, data.entries, week.key]);
  const game = useGamification(data, now);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [teamDrawer, setTeamDrawer] = useState(false);
  const nameOf = (pid: string) => {
    const p = data.participants.find((x) => x.id === pid);
    return p ? p.name : "—";
  };
  const openProfile = (pid: string) => (e: React.SyntheticEvent) => {
    e.stopPropagation();
    setProfileId(pid);
  };
  const stopUp = (e: React.SyntheticEvent) => e.stopPropagation();
  const fresh = useFreshMove(events, now);
  const highlights = useMemo(() => latestHighlights(events), [events]);
  const [drawer, setDrawer] = useState(false);
  const avatarIds = list.map((s) => participantAvatarId(s.participant, data.collaborators));
  const urls = useAvatarUrls(avatarIds, !data.demo);
  const srcOf = (s: Standing) => {
    const id = participantAvatarId(s.participant, data.collaborators);
    return id ? urls[id] : undefined;
  };

  const leader = list[0] && list[0].count > 0 ? list[0] : null;
  const congrats = !!leader && isCongratsTime(now, tz, data.settings.congratsHour);

  if (congrats && leader) {
    return <Congrats leader={leader} others={list.slice(1, 3)} src={srcOf(leader)} reducedMotion={!!reducedMotion} />;
  }

    const podium = [list[1], list[0], list[2]]; // 2º, 1º, 3º

  return (
    <div className="relative grid h-full w-full grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden bg-bg px-7 pb-4 pt-4">
      <header className="flex items-center">
        <Trophy className="h-9 w-9 flex-none" style={{ color: MEDAL[0] }} aria-hidden />
        <h1 className="ml-3 truncate text-[2rem] font-bold tracking-tight">{data.settings.title || "Ranking de chamados"}</h1>
        <span className="ml-4 flex-none text-lg text-muted">
          semana {shortDate(week.key)} – {shortDate(week.friday)}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setTeamDrawer(true);
          }}
          onPointerUp={(e) => e.stopPropagation()}
          className="ml-auto flex h-11 flex-none items-center rounded-full bg-surface-2 px-4 text-base font-semibold active:opacity-70"
          aria-label="Ver conquistas da equipe"
        >
          <span className="mr-1.5">🏆</span>
          Conquistas
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setDrawer(true);
          }}
          onPointerUp={(e) => e.stopPropagation()}
          className="ml-2 flex h-11 flex-none items-center rounded-full bg-surface-2 px-4 text-base font-semibold active:opacity-70"
          aria-label="Ver ultrapassagens"
        >
          <Zap className="mr-1.5 h-5 w-5" style={{ color: MEDAL[0] }} aria-hidden />
          Ultrapassagens
          {events.length > 0 && <span className="tabular ml-2 rounded-full bg-bg px-2 text-sm text-muted">{events.length}</span>}
        </button>
        <span className="ml-5 flex-none text-lg text-muted">
          zera em <b className="tabular font-semibold text-fg">{untilReset(week.resetsAt - now)}</b>
        </span>
        <span className="tabular ml-6 flex-none text-[2rem] font-semibold">
          {new Date(now).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: tz })}
        </span>
      </header>

      {fresh && (
        <div
          className="animate-pop-in absolute bottom-5 left-0 right-0 z-20 mx-auto flex max-w-[56rem] items-center rounded-2xl px-6 py-4"
          style={{ backgroundColor: "rgb(var(--surface))", border: "3px solid " + MEDAL[0], boxShadow: "0 10px 30px rgba(0,0,0,0.5)" }}
          role="status"
          data-aviso-ultrapassagem
        >
          {(() => {
            const { Icon, color } = MOVE_ICON[fresh.kind];
            return <Icon className="mr-4 h-10 w-10 flex-none" style={{ color }} aria-hidden />;
          })()}
          <span className="text-2xl font-bold leading-tight">{fresh.text}</span>
        </div>
      )}

      {drawer && <MovesDrawer events={events} today={today} tz={tz} onClose={() => setDrawer(false)} />}
      {teamDrawer && game && (
        <TeamAchievementsDrawer occurrences={game.occurrences} byId={game.byId} nameOf={nameOf} timeZone={tz} onClose={() => setTeamDrawer(false)} />
      )}
      {game && <AchievementToasts occurrences={game.occurrences} byId={game.byId} nameOf={nameOf} now={now} />}
      {profileId && game && game.participants.get(profileId) && (() => {
        const st = list.find((x) => x.participant.id === profileId);
        const part = data.participants.find((x) => x.id === profileId)!;
        const aid = participantAvatarId(part, data.collaborators);
        return (
          <ProfileModal
            participant={part}
            src={aid ? urls[aid] : undefined}
            game={game.participants.get(profileId)!}
            result={game}
            standing={st}
            leaderCount={list[0] ? list[0].count : 0}
            timeZone={tz}
            onClose={() => setProfileId(null)}
          />
        );
      })()}

      {list.length === 0 ? (
        <div className="flex flex-col items-center justify-center text-center text-muted">
          <Trophy className="h-20 w-20 opacity-50" aria-hidden />
          <p className="mt-4 text-2xl">Nenhum participante ainda.</p>
          <p className="mt-1 text-lg">Cadastre a equipe em /admin → Ranking.</p>
        </div>
      ) : (
        <div className="mx-auto mt-1 flex min-h-0 w-full max-w-[70rem] flex-col">
          {/* Centralizado na vertical: em janelas mais altas que 16:10 o espaço extra fica dividido em cima e embaixo. */}
          <div className="flex min-h-0 flex-1 flex-col justify-center">
            {/* Pódio */}
            <div className="mx-auto grid w-full max-w-[56rem] flex-none grid-cols-3 items-end" style={{ columnGap: "1.5rem" }}>
              {podium.map((s, i) => {
                const place = i === 1 ? 0 : i === 0 ? 1 : 2; // índice da medalha
                if (!s) return <div key={"vazio" + i} />;
                const first = place === 0;
                const blockH = first ? 86 : place === 1 ? 64 : 50;
                const photoH = first ? 180 : 144;
                const crown = first && s.count > 0;
                return (
                  <div key={s.participant.id} className="flex min-w-0 flex-col items-center">
                    <div
                      className="relative flex cursor-pointer flex-col items-center"
                      onClick={openProfile(s.participant.id)}
                      onPointerUp={stopUp}
                      role="button"
                      aria-label={"Perfil de " + s.participant.name}
                    >
                      {crown && (
                        <Crown
                          className="animate-crown-bob relative z-10 -mb-2 h-11 w-11 flex-none"
                          style={{ color: MEDAL[0], fill: MEDAL[0] }}
                          aria-label="Coroa do líder"
                        />
                      )}
                      <PodiumPhoto participant={s.participant} src={srcOf(s)} place={place} height={photoH} />
                    </div>
                    <div className={cx("mt-1 max-w-full truncate font-semibold", first ? "text-2xl" : "text-xl")}>{s.participant.name}</div>
                    {game && game.participants.get(s.participant.id) && (
                      <div className="mt-0.5 flex max-w-full justify-center">
                        <GameIndicators game={game.participants.get(s.participant.id)!} byId={game.byId} size={first ? 26 : 22} />
                      </div>
                    )}
                    <div
                      className="animate-grow-up mt-1 flex w-full flex-col items-center justify-center rounded-t-2xl"
                      style={{
                        height: blockH,
                        transformOrigin: "bottom",
                        backgroundColor: MEDAL_SOFT[place],
                        borderTop: "5px solid " + MEDAL[place],
                        animationDelay: (place === 0 ? 300 : place === 1 ? 150 : 0) + "ms",
                      }}
                    >
                      <span
                        key={s.count}
                        className={cx("tabular animate-bump font-bold leading-none", first ? "text-[3.25rem]" : "text-[2.5rem]")}
                        style={first ? { color: "#fde68a" } : undefined}
                      >
                        {s.count}
                      </span>
                      <span className="mt-0.5 text-sm text-muted">
                        chamados · <b style={{ color: MEDAL[place] }}>{place + 1}º</b>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Lista completa */}
            <ol className={cx("mt-2.5 grid min-h-0 content-start gap-1", list.length > 5 && "grid-cols-2 gap-x-3")}>
              {list.map((s) => {
                const place = s.position - 1;
                const medal = place < 3 && s.count > 0 ? MEDAL[place] : undefined;
                return (
                  <li
                    key={s.participant.id}
                    className="grid items-center rounded-2xl border border-border/50 px-3 py-1"
                    style={{
                      gridTemplateColumns: "2.75rem 3.5rem minmax(12rem,17rem) minmax(0,1fr) 3.75rem",
                      columnGap: "0.75rem",
                      backgroundColor: place === 0 && medal ? MEDAL_SOFT[0] : undefined,
                    }}
                  >
                    <span className="text-2xl font-bold" style={{ color: medal || "rgb(var(--muted))" }}>
                      {s.position}º
                    </span>
                    <span onClick={openProfile(s.participant.id)} onPointerUp={stopUp} role="button" aria-label={"Perfil de " + s.participant.name} className="-my-1 flex cursor-pointer justify-center">
                      <ListAvatar participant={s.participant} src={srcOf(s)} size={56} />
                    </span>
                    <span className="flex min-w-0 flex-col justify-center">
                    <span className="flex min-w-0 items-center">
                      <span className="truncate text-xl font-semibold">{s.participant.name}</span>
                      {s.today > 0 && (
                        <span className="ml-2 flex-none rounded-full bg-ok/15 px-2 py-0.5 text-sm font-semibold text-ok">+{s.today} hoje</span>
                      )}
                      {s.rejectedToday > 0 && (
                        <span className="ml-1.5 flex-none rounded-full bg-alert-15/15 px-2 py-0.5 text-sm font-semibold text-alert-15" title="Chamados rejeitados hoje">
                          {s.rejectedToday} rej.
                        </span>
                      )}
                    </span>
                    {game && game.participants.get(s.participant.id) && (
                      <span className="mt-0.5 flex">
                        <GameIndicators game={game.participants.get(s.participant.id)!} byId={game.byId} size={20} />
                      </span>
                    )}
                    </span>
                    {(() => {
                      const h = highlights.get(s.participant.id);
                      if (!h) return <span className="truncate text-base text-muted">—</span>;
                      const { Icon, color } = MOVE_ICON[h.kind];
                      return (
                        <span className="flex min-w-0 items-center" data-destaque>
                          <Icon className="mr-2 h-5 w-5 flex-none" style={{ color }} aria-hidden />
                          <span className="truncate text-base" style={h.kind === "rejeitado" ? { color } : undefined}>
                            {capitalize(h.short)}
                          </span>
                          <span className="tabular ml-2 flex-none text-sm text-muted">{eventTime(h.at, today, tz)}</span>
                        </span>
                      );
                    })()}
                    <span key={s.count} className="tabular animate-bump text-right text-3xl font-bold">
                      {s.count}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>

        </div>
      )}

      <span />
    </div>
  );
}

/** Sexta-feira (a partir da hora configurada até 23:00): parabéns ao vencedor. */
function Congrats({
  leader,
  others,
  src,
  reducedMotion,
}: {
  leader: Standing;
  others: Standing[];
  src?: string;
  reducedMotion: boolean;
}) {
  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-bg text-center">
      {!reducedMotion && <Confetti count={60} />}
      <div className="relative flex flex-col items-center">
        <div className="animate-rise text-xl font-bold uppercase tracking-[0.3em]" style={{ color: MEDAL[0] }}>
          1º lugar da semana
        </div>
        <Crown
          className="animate-crown-bob relative z-10 -mb-4 mt-3 h-24 w-24"
          style={{ color: MEDAL[0], fill: MEDAL[0] }}
          aria-label="Coroa do vencedor"
        />
        {src && leader.participant.photoStyle === "recorte" ? (
          <img src={src} alt={leader.participant.name} className="animate-pop-in block w-auto object-contain" style={{ height: 330 }} />
        ) : (
          <RankAvatar participant={leader.participant} src={src} size={280} ring={MEDAL[0]} className="animate-pop-in" />
        )}
        <h1 className="animate-rise mt-6 text-6xl font-bold tracking-tight">Parabéns, {leader.participant.name}!</h1>
        <p className="animate-rise mt-3 text-2xl text-muted">
          <b className="font-bold" style={{ color: "#fde68a" }}>
            {leader.count} {leader.count === 1 ? "chamado fechado" : "chamados fechados"}
          </b>{" "}
          nesta semana
        </p>
        {others.length > 0 && (
          <div className="animate-rise mt-8 flex items-center text-xl text-muted">
            {others.map((s, i) => (
              <span key={s.participant.id} className="mx-5 flex items-center">
                <b className="mr-2" style={{ color: MEDAL[i + 1] }}>
                  {s.position}º
                </b>
                {s.participant.name} · <span className="tabular ml-1 text-fg">{s.count}</span>
              </span>
            ))}
          </div>
        )}
        <p className="mt-8 text-base text-muted">O ranking zera hoje às 23:00 e recomeça no sábado.</p>
      </div>
    </div>
  );
}

export const RankingScreen = memo(RankingScreenImpl);
