/**
 * Relógio único da aplicação.
 *
 * - Um só `setTimeout` para o app inteiro (em vez de um intervalo por
 *   componente), alinhado ao próximo segundo cheio.
 * - Cada tick lê `Date.now()` de novo: nunca acumula contadores, então não
 *   há deriva mesmo após horas/dias, nem após o tablet suspender.
 * - Ao voltar do segundo plano (visibilitychange/pageshow/focus) o relógio
 *   é ressincronizado imediatamente.
 * - O timer só existe enquanto houver inscritos; ao desmontar tudo, para.
 * - `setTimeOffset()` é o gancho do MODO DE DEMONSTRAÇÃO (Fase 7): desloca o
 *   "agora" do app sem alterar a data do tablet. Fica isolado aqui para que
 *   o funcionamento real nunca dependa dele.
 */

type Listener = () => void;

let offsetMs = 0;
let current = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<Listener>();

/** Fonte de tempo da aplicação (epoch ms). Use no lugar de Date.now(). */
export function now(): number {
  return Date.now() + offsetMs;
}

export function getTimeOffset(): number {
  return offsetMs;
}

/** Apenas para modo demonstração e testes. */
export function setTimeOffset(ms: number): void {
  offsetMs = ms;
  resync();
}

function emit(): void {
  listeners.forEach((l) => {
    try {
      l();
    } catch (err) {
      // Um componente com erro não pode parar o relógio do painel.
      console.error("[clock] listener falhou", err);
    }
  });
}

function schedule(): void {
  if (timer !== null) clearTimeout(timer);
  const t = now();
  // +15 ms garante que acordamos já no segundo seguinte.
  const delay = 1000 - (((t % 1000) + 1000) % 1000) + 15;
  timer = setTimeout(tick, delay);
}

function tick(): void {
  timer = null;
  current = Math.floor(now() / 1000) * 1000;
  emit();
  if (listeners.size > 0) schedule();
}

function resync(): void {
  if (listeners.size === 0) return;
  tick();
}

function onVisibility(): void {
  if (typeof document !== "undefined" && document.visibilityState === "visible") resync();
}

function attachGlobal(): void {
  if (typeof window === "undefined") return;
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pageshow", resync);
  window.addEventListener("focus", resync);
  window.addEventListener("online", resync);
}

function detachGlobal(): void {
  if (typeof window === "undefined") return;
  document.removeEventListener("visibilitychange", onVisibility);
  window.removeEventListener("pageshow", resync);
  window.removeEventListener("focus", resync);
  window.removeEventListener("online", resync);
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    attachGlobal();
    tick();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      detachGlobal();
    }
  };
}

/** Instante atual arredondado ao segundo (snapshot estável para React). */
export function getSnapshot(): number {
  if (current === 0) current = Math.floor(now() / 1000) * 1000;
  return current;
}

/** No HTML estático gerado no build não existe "agora": devolve 0. */
export function getServerSnapshot(): number {
  return 0;
}
