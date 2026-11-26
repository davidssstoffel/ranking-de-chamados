import type { Collaborator } from "@/domain/types";
import { cx } from "./styles";

/** Paleta de fundos para o avatar padrão (iniciais). */
const BACKGROUNDS = [
  "bg-cat-reuniao",
  "bg-cat-reserva",
  "bg-cat-evento",
  "bg-cat-compromisso",
  "bg-cat-aviso",
  "bg-accent",
];

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.charAt(0) ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1]!.charAt(0) : "";
  return (first + last).toUpperCase();
}

/**
 * Avatar padrão com iniciais. Na Fase 5, quando houver imagem cadastrada
 * (Blob no IndexedDB), ela substitui as iniciais via prop `src`.
 */
export function Avatar({
  person,
  src,
  className,
}: {
  person: Pick<Collaborator, "id" | "fullName" | "displayName">;
  src?: string;
  className?: string;
}) {
  if (src) {
    return <img src={src} alt={person.displayName} className={cx("rounded-full object-cover", className)} />;
  }
  return (
    <div
      className={cx(
        "flex flex-none items-center justify-center rounded-full font-semibold text-bg",
        BACKGROUNDS[hash(person.id) % BACKGROUNDS.length],
        className,
      )}
      aria-label={person.displayName}
    >
      {initials(person.fullName || person.displayName)}
    </div>
  );
}
