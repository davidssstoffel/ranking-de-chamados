"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Trophy } from "lucide-react";
import { getCelebrationState } from "@/engines/celebration";
import { useAvatarUrls } from "@/hooks/useAvatarUrls";
import { usePanelData } from "@/hooks/usePanelData";
import { useRankingData } from "@/hooks/useRankingData";
import { now as clockNow } from "@/lib/time/clock";
import { useNowMinute } from "@/lib/time/useNow";
import { useCloudStatus } from "@/cloud/client";
import { RankingScreen } from "@/components/ranking/RankingScreen";
import { CelebrationOverlay } from "./CelebrationOverlay";
import { FullscreenButton } from "./FullscreenButton";
import { ScaledStage } from "./ScaledStage";

const PREVIEW_MS = 5 * 60 * 1000;

/** `?preview=<id>` (ou `?preview=hoje`) — pré-visualização vinda do /admin. Nada é gravado. */
function readPreviewParam(): string | null {
  try {
    const m = /(?:^|[?&])preview=([^&]+)/.exec(window.location.search);
    return m ? decodeURIComponent(m[1]!) : null;
  } catch {
    return null;
  }
}

/**
 * Tela de parede (1280×800, sem rolagem): o ranking de chamados com a
 * gamificação. Na hora cheia do dia de um aniversário, a comemoração
 * aparece por cima durante 5 minutos.
 */
export function PanelScreen() {
  const { data, error, dismissCelebration } = usePanelData();
  const ranking = useRankingData();
  const [preview, setPreview] = useState<{ target: string; startsAt: number } | null>(null);
  useEffect(() => {
    const target = readPreviewParam();
    if (target) setPreview({ target, startsAt: clockNow() });
  }, []);
  const now = useNowMinute() || 0;
  const cloud = useCloudStatus();
  const timeZone = data?.settings.timeZone ?? "America/Sao_Paulo";

  // Avisos da nuvem só aparecem se persistirem (uma falha rápida de rede não assusta ninguém).
  const cloudWarning =
    data?.source !== "local" || !cloud.enabled || !cloud.ready
      ? undefined
      : !cloud.role && !cloud.offline
        ? "Este tablet não está conectado à nuvem — toque aqui para conectar."
        : cloud.failingSince && now && Date.now() - cloud.failingSince > 15 * 60 * 1000
          ? "Sem contato com a nuvem há alguns minutos — mostrando os dados salvos neste tablet."
          : undefined;
  const warning = data?.storageWarning || cloudWarning;

  // Comemoração: janela derivada do horário (HH:00–HH:05), sem contadores.
  const celebration = useMemo(() => {
    if (!data || !now) return null;
    return getCelebrationState(data.collaborators, now, timeZone, data.dismissedCelebrationKey, {
      startHour: data.settings.celebrationStartHour,
      endHour: data.settings.celebrationEndHour,
    });
  }, [data, now, timeZone]);

  // Pré-visualização (do /admin): 5 min a partir da abertura, sem gravar nada.
  const previewPeople = useMemo(() => {
    if (!preview || !data) return null;
    if (now && now >= preview.startsAt + PREVIEW_MS) return null;
    const people = preview.target === "hoje" ? celebration?.people ?? [] : data.collaborators.filter((c) => c.id === preview.target);
    return people.length ? people : null;
  }, [preview, data, now, celebration]);

  const showCelebration = !!previewPeople || !!celebration?.active;
  const celebrationPeople = previewPeople ?? celebration?.people ?? [];
  // Arquivos animados só são carregados enquanto a comemoração está na tela.
  const avatarUrls = useAvatarUrls(
    showCelebration ? celebrationPeople.map((c) => c.avatarId).concat(celebrationPeople.map((c) => c.animatedAvatar?.id)) : [],
    data?.source === "local",
  );

  const closeCelebration = useCallback(() => {
    if (previewPeople) setPreview(null);
    else if (celebration?.window) dismissCelebration(celebration.window.key);
  }, [previewPeople, celebration, dismissCelebration]);

  return (
    <ScaledStage>
    <div className="relative h-full w-full overflow-hidden">
      {error && !ranking ? (
        <div className="flex h-full items-center justify-center px-8 text-xl text-alert-15">
          <AlertTriangle className="mr-3 h-7 w-7" aria-hidden />
          Não foi possível carregar os dados: {error}
        </div>
      ) : !ranking ? (
        <div className="flex h-full items-center justify-center text-xl text-muted">
          <Trophy className="mr-3 h-8 w-8 opacity-60" aria-hidden /> Carregando o ranking…
        </div>
      ) : (
        <RankingScreen data={ranking} reducedMotion={ranking.reducedMotion} />
      )}

      {warning && !showCelebration && (
        <a
          href={cloudWarning && !cloud.role && !data?.storageWarning ? "/conectar/" : undefined}
          className="absolute bottom-0 left-0 right-0 z-20 flex items-center justify-center bg-alert-15/90 px-4 py-1.5 text-base font-medium text-white"
          data-aviso-painel
        >
          <AlertTriangle className="mr-2 h-5 w-5 flex-none" aria-hidden />
          {warning}
        </a>
      )}

      {showCelebration && (celebration?.window || previewPeople) && (
        <CelebrationOverlay
          people={celebrationPeople}
          avatarUrls={avatarUrls}
          startsAt={previewPeople ? preview!.startsAt : celebration!.window!.startsAt}
          endsAt={previewPeople ? preview!.startsAt + PREVIEW_MS : celebration!.window!.endsAt}
          reducedMotion={!!data?.settings.reducedMotion}
          preview={!!previewPeople}
          onClose={closeCelebration}
        />
      )}
      <FullscreenButton />
    </div>
    </ScaledStage>
  );
}
