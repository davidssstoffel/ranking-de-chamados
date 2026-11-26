"use client";

import { useSyncExternalStore } from "react";
import { getServerSnapshot, getSnapshot, subscribe } from "./clock";

/**
 * Instante atual (epoch ms, arredondado ao segundo).
 * Devolve 0 durante a pré-renderização/hidratação — trate 0 como
 * "ainda carregando" para não gerar divergência de hidratação.
 */
export function useNowSecond(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

const minuteSnapshot = () => Math.floor(getSnapshot() / 60000) * 60000;

/**
 * Instante atual arredondado ao minuto. O componente só re-renderiza quando
 * o minuto muda (o snapshot é igual nos outros 59 ticks), economizando CPU.
 */
export function useNowMinute(): number {
  return useSyncExternalStore(subscribe, minuteSnapshot, getServerSnapshot);
}

/**
 * Instante atual arredondado a blocos de `bucketMs` (ex.: 12 s para rodízio
 * de mensagens). Re-renderiza só quando o bloco muda.
 */
export function useNowBucket(bucketMs: number): number {
  return useSyncExternalStore(
    subscribe,
    () => Math.floor(getSnapshot() / bucketMs) * bucketMs,
    getServerSnapshot,
  );
}
