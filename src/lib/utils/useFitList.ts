"use client";

import { useLayoutEffect, useRef, useState, type DependencyList } from "react";

/**
 * Mostra só os itens de uma lista que cabem inteiros na altura disponível.
 *
 * Em vez de "cabem N itens" fixo no código, mede o layout real após cada
 * renderização: itens que ultrapassam o fundo do contêiner ficam ocultos
 * (`visibility: hidden`) e a quantidade oculta é devolvida para exibir "+N".
 * Assim a tela nunca rola, em 1280×800 ou em outros tamanhos.
 *
 * Requisitos: o contêiner deve ter `position: relative` (para `offsetTop`
 * dos filhos ser relativo a ele) e altura definida (flex-1/min-h-0).
 * A linha "+N" deve ter `data-fit-skip` e posição absoluta no rodapé;
 * `reservePx` reserva espaço para ela quando há itens ocultos.
 */
export function useFitList<T extends HTMLElement>(deps: DependencyList, reservePx = 28) {
  const ref = useRef<T | null>(null);
  const [hidden, setHidden] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const apply = (max: number): number => {
      let overflow = false;
      let count = 0;
      const children = el.children;
      for (let i = 0; i < children.length; i++) {
        const c = children[i] as HTMLElement;
        if (c.hasAttribute("data-fit-skip")) continue;
        if (!overflow && c.offsetTop + c.offsetHeight <= max + 1) {
          c.style.visibility = "";
        } else {
          overflow = true;
          c.style.visibility = "hidden";
          count++;
        }
      }
      return count;
    };

    const measure = () => {
      let count = apply(el.clientHeight);
      if (count > 0) count = apply(el.clientHeight - reservePx);
      setHidden((prev) => (prev === count ? prev : count));
    };

    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { ref, hidden };
}
