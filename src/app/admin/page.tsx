import { AdminDashboard } from "@/components/admin/AdminDashboard";

/**
 * /admin — ferramenta de edição dos dados LOCAIS deste navegador.
 * Não há login: os dados não estão num servidor, então não há o que
 * proteger remotamente. Uma senha aqui daria falsa sensação de segurança.
 */
export default function AdminPage() {
  return <AdminDashboard />;
}
