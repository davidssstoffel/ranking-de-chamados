import type { Metadata } from "next";
import { RankingPage } from "@/components/ranking/RankingPage";

export const metadata: Metadata = { title: "Ranking de chamados" };

/** Página estática: os dados são lidos do aparelho (IndexedDB) depois de abrir. */
export default function Page() {
  return <RankingPage />;
}
