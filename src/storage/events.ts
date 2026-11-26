/**
 * Aviso de "dados mudaram" entre páginas e abas da mesma origem.
 *
 * - Mesma página: evento local (listeners em memória).
 * - Outras abas/janelas: evento `storage` do localStorage (Chrome 1+),
 *   em vez de BroadcastChannel, por compatibilidade com WebViews antigas.
 *
 * O painel escuta isso para recarregar os dados assim que algo é salvo
 * no /admin, sem precisar recarregar a página.
 */

const KEY = "swc-data-version";
type Listener = () => void;
const listeners = new Set<Listener>();

export function notifyDataChanged(): void {
  try {
    window.localStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* localStorage indisponível: só a própria página é avisada */
  }
  listeners.forEach((l) => {
    try {
      l();
    } catch (err) {
      console.error("[data-events] listener falhou", err);
    }
  });
}

export function onDataChanged(listener: Listener): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
