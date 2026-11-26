"use client";

import { useEffect, useRef, useState } from "react";
import type { AvatarRecord } from "@/domain/types";
import { getStorage } from "@/storage";

/**
 * Converte IDs de avatar (Blobs no IndexedDB) em URLs exibíveis.
 *
 * - Carrega só os avatares pedidos (não lê todos os Blobs do banco).
 * - Revoga as Object URLs que deixam de ser usadas e todas ao desmontar —
 *   essencial num painel que fica ligado por dias (evita vazamento de memória).
 */
export function useAvatarUrls(ids: (string | undefined)[], enabled = true): Record<string, string> {
  const wanted = ids.filter((x): x is string => !!x).sort().join(",");
  const cache = useRef<Map<string, string>>(new Map());
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const need = wanted ? wanted.split(",") : [];
    const map = cache.current;

    // Libera o que não é mais necessário.
    map.forEach((url, id) => {
      if (need.indexOf(id) < 0) {
        URL.revokeObjectURL(url);
        map.delete(id);
      }
    });

    const missing = need.filter((id) => !map.has(id));
    const publish = () => {
      const out: Record<string, string> = {};
      map.forEach((url, id) => (out[id] = url));
      setUrls(out);
    };

    if (missing.length === 0) {
      publish();
      return;
    }
    getStorage()
      .then(async (s) => {
        const records = await Promise.all(missing.map((id) => s.store.avatars.get(id)));
        if (!alive) return;
        records.forEach((r: AvatarRecord | undefined) => {
          if (r && r.blob instanceof Blob && !map.has(r.id)) map.set(r.id, URL.createObjectURL(r.blob));
        });
        publish();
      })
      .catch(() => {
        if (alive) publish();
      });
    return () => {
      alive = false;
    };
  }, [wanted, enabled]);

  useEffect(() => {
    const map = cache.current;
    return () => {
      map.forEach((url) => URL.revokeObjectURL(url));
      map.clear();
    };
  }, []);

  return urls;
}
