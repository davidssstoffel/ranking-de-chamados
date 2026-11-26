"use client";

import { memo } from "react";
import { ArrowLeft, PartyPopper } from "lucide-react";
import type { Collaborator } from "@/domain/types";
import { useNowSecond } from "@/lib/time/useNow";
import { Avatar } from "@/components/ui/Avatar";
import { AnimatedAvatar } from "@/components/ui/AnimatedAvatar";
import { cx } from "@/components/ui/styles";
import { Confetti } from "./Confetti";

interface Props {
  people: Collaborator[];
  avatarUrls: Record<string, string>;
  /** Fim da janela de 5 min (para a barra de tempo). */
  endsAt: number;
  startsAt: number;
  reducedMotion: boolean;
  preview: boolean;
  onClose: () => void;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return names.slice(0, -1).join(", ") + " e " + names[names.length - 1];
}

/** Tamanho dos avatares conforme a quantidade de aniversariantes. */
function avatarSize(n: number): string {
  if (n === 1) return "h-[19rem] w-[19rem] text-7xl";
  if (n === 2) return "h-56 w-56 text-5xl";
  if (n === 3) return "h-48 w-48 text-4xl";
  if (n <= 5) return "h-36 w-36 text-3xl";
  return "h-28 w-28 text-2xl";
}

/** Quantas animações podem rodar juntas (o Android tem poucos decodificadores de vídeo). */
const MAX_ANIMATED = 3;
const MAX_VIDEOS = 2;

/** Decide quem aparece animado: os primeiros, respeitando os limites. */
function pickAnimated(people: Collaborator[], urls: Record<string, string>): Set<string> {
  const out = new Set<string>();
  let videos = 0;
  for (const p of people) {
    const a = p.animatedAvatar;
    if (!a || !urls[a.id] || out.size >= MAX_ANIMATED) continue;
    if (a.media === "video") {
      if (videos >= MAX_VIDEOS) continue;
      videos++;
    }
    out.add(p.id);
  }
  return out;
}

function PersonAvatar({
  person,
  urls,
  animate,
  className,
}: {
  person: Collaborator;
  urls: Record<string, string>;
  animate: boolean;
  className: string;
}) {
  const still = <Avatar person={person} src={person.avatarId ? urls[person.avatarId] : undefined} className={className} />;
  const a = person.animatedAvatar;
  if (!animate || !a || !urls[a.id]) return still;
  return (
    <AnimatedAvatar
      url={urls[a.id]!}
      media={a.media}
      width={a.width}
      height={a.height}
      framing={a.framing}
      className={className}
      fallback={still}
    />
  );
}

/**
 * Tela comemorativa em tela cheia. Visual festivo com gradiente, bandeirinhas
 * e balões em CSS (sem imagens externas nem 3D), confetes em Canvas 2D e
 * animações de entrada. Tema fixo (independe de claro/escuro).
 */
function CelebrationOverlayImpl({
  people,
  avatarUrls,
  endsAt,
  startsAt,
  reducedMotion,
  preview,
  onClose,
}: Props) {
  const nowSec = useNowSecond();
  const total = endsAt - startsAt;
  const progress = nowSec && total > 0 ? Math.min(1, Math.max(0, (nowSec - startsAt) / total)) : 0;
  const single = people.length === 1;
  const animated = pickAnimated(people, avatarUrls);
  const names = joinNames(people.map((p) => p.displayName.toUpperCase()));

  return (
    <div
      className="fixed bottom-0 left-0 right-0 top-0 z-40 overflow-hidden text-white"
      style={{ background: "linear-gradient(135deg, #1e1b4b 0%, #4c1d95 42%, #9d174d 78%, #be123c 100%)" }}
      role="dialog"
      aria-modal="true"
      aria-label={"Feliz aniversário, " + joinNames(people.map((p) => p.displayName))}
    >
      {/* Luzes suaves de fundo (gradientes estáticos — sem blur). */}
      <div className="pointer-events-none absolute -left-40 -top-40 h-[36rem] w-[36rem] rounded-full" style={{ background: "radial-gradient(circle, rgba(250,204,21,0.25), transparent 65%)" }} />
      <div className="pointer-events-none absolute -bottom-48 -right-32 h-[40rem] w-[40rem] rounded-full" style={{ background: "radial-gradient(circle, rgba(56,189,248,0.22), transparent 65%)" }} />

      {/* Bandeirinhas */}
      <svg className="pointer-events-none absolute left-0 top-0 w-full" height="70" viewBox="0 0 1280 70" preserveAspectRatio="none" aria-hidden>
        <path d="M0 8 Q640 60 1280 8" stroke="rgba(255,255,255,0.5)" strokeWidth="2" fill="none" />
        {Array.from({ length: 16 }, (_, i) => {
          const x = 40 + i * 78;
          const t = x / 1280;
          const y = 8 + 4 * 52 * t * (1 - t);
          const colors = ["#facc15", "#f472b6", "#38bdf8", "#34d399", "#fb923c", "#a78bfa"];
          return <path key={i} d={`M${x - 16} ${y} L${x + 16} ${y} L${x} ${y + 34} Z`} fill={colors[i % colors.length]} opacity="0.9" />;
        })}
      </svg>

      {/* Balões em CSS */}
      {[
        { left: "4%", top: "30%", color: "#f472b6", delay: "0s" },
        { left: "10%", top: "58%", color: "#facc15", delay: "1.2s" },
        { left: "88%", top: "26%", color: "#38bdf8", delay: "0.6s" },
        { left: "93%", top: "55%", color: "#34d399", delay: "1.8s" },
      ].map((b, i) => (
        <div key={i} className="pointer-events-none absolute animate-float-slow" style={{ left: b.left, top: b.top, animationDelay: b.delay }} aria-hidden>
          <div className="h-20 w-16 rounded-full" style={{ background: `radial-gradient(circle at 35% 30%, rgba(255,255,255,0.7), ${b.color} 35%, ${b.color})`, opacity: 0.85 }} />
          <div className="mx-auto h-16 w-px bg-white/40" />
        </div>
      ))}

      {/* Com avatar animado rodando, menos partículas para não disputar CPU. */}
      {!reducedMotion && <Confetti count={animated.size > 0 ? 40 : people.length > 3 ? 55 : 70} />}

      {/* Conteúdo */}
      <div className={cx("relative flex h-full flex-col items-center justify-center px-16 pt-16", "pb-20")}>
        {single ? (
          <div className="flex w-full max-w-6xl items-center justify-center">
            <div className="flex-none animate-pop-in rounded-full p-2" style={{ background: "linear-gradient(135deg,#facc15,#f472b6,#38bdf8)", boxShadow: "0 0 80px rgba(250,204,21,0.35)" }}>
              <PersonAvatar person={people[0]!} urls={avatarUrls} animate={animated.has(people[0]!.id)} className={cx(avatarSize(1), "border-4 border-white/90 bg-white/10")} />
            </div>
            <div className="ml-14 min-w-0">
              <div className="flex animate-rise items-center text-2xl font-semibold uppercase tracking-[0.3em] text-amber-200" style={{ animationDelay: "250ms" }}>
                <PartyPopper className="mr-3 h-8 w-8" aria-hidden />
                Feliz aniversário!
              </div>
              <h1 className="mt-3 animate-rise text-[4.5rem] font-black leading-none tracking-tight" style={{ animationDelay: "450ms", textShadow: "0 4px 24px rgba(0,0,0,0.35)" }}>
                PARABÉNS,
                <br />
                <span className="text-amber-300">{names}!</span>
              </h1>
              <div className="mt-4 animate-rise text-3xl font-bold tracking-wide" style={{ animationDelay: "650ms" }}>
                FELIZ ANIVERSÁRIO!
              </div>
              {people[0]!.birthdayMessage && (
                <p className="mt-5 max-w-2xl animate-rise text-2xl italic leading-snug text-white/90" style={{ animationDelay: "850ms" }}>
                  “{people[0]!.birthdayMessage}”
                </p>
              )}
              <p className="mt-4 animate-rise text-xl text-white/70" style={{ animationDelay: "1000ms" }}>
                {people[0]!.department}
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="flex animate-rise items-center text-2xl font-semibold uppercase tracking-[0.3em] text-amber-200">
              <PartyPopper className="mr-3 h-8 w-8" aria-hidden />
              Aniversariantes do dia
            </div>
            <h1 className="mt-2 animate-rise text-center text-6xl font-black leading-tight" style={{ animationDelay: "200ms", textShadow: "0 4px 24px rgba(0,0,0,0.35)" }}>
              PARABÉNS, <span className="text-amber-300">{names}!</span>
            </h1>
            <div className="mt-1 animate-rise text-3xl font-bold tracking-wide" style={{ animationDelay: "350ms" }}>
              FELIZ ANIVERSÁRIO!
            </div>
            <div className={cx("flex flex-wrap justify-center", "mt-8")}>
              {people.map((p, i) => (
                <div key={p.id} className="mx-5 mb-4 flex w-56 animate-pop-in flex-col items-center text-center" style={{ animationDelay: 400 + i * 180 + "ms" }}>
                  <div className="rounded-full p-1.5" style={{ background: "linear-gradient(135deg,#facc15,#f472b6,#38bdf8)" }}>
                    <PersonAvatar person={p} urls={avatarUrls} animate={animated.has(p.id)} className={cx(avatarSize(people.length), "border-4 border-white/90 bg-white/10")} />
                  </div>
                  <div className="mt-3 text-2xl font-bold">{p.displayName}</div>
                  <div className="text-base text-white/70">{p.department}</div>
                  {p.birthdayMessage && <p className="mt-1 line-clamp-2 text-base italic text-white/85">“{p.birthdayMessage}”</p>}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Rodapé: voltar + tempo restante */}
      <div className="absolute bottom-0 left-0 right-0 flex items-center px-6 pb-5">
        <button
          type="button"
          onClick={onClose}
          className="flex h-11 items-center rounded-full bg-white/15 px-5 text-base font-medium text-white active:bg-white/25"
        >
          <ArrowLeft className="mr-2 h-5 w-5" aria-hidden />
          Voltar ao ranking
        </button>
        {preview && <span className="ml-4 rounded-full bg-black/30 px-3 py-1 text-sm">Pré-visualização — nada é gravado</span>}
        <div className="ml-auto h-1.5 w-56 overflow-hidden rounded-full bg-white/20" aria-hidden>
          <div className="h-full rounded-full bg-white/70" style={{ width: (1 - progress) * 100 + "%" }} />
        </div>
      </div>
    </div>
  );
}

export const CelebrationOverlay = memo(CelebrationOverlayImpl);
