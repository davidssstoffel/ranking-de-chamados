/**
 * Catálogo padrão da gamificação. Tudo aqui pode ser alterado pelo
 * administrador (/admin/gamificacao): nomes, ícones, números, raridade e se
 * está ativa. As alterações ficam em GamificationSettings.overrides; as
 * conquistas criadas pelo administrador ficam em GamificationSettings.custom.
 *
 * Ícones: só emojis do Unicode ≤ 9 (Android 7). Os pedidos originalmente com
 * emojis mais novos foram trocados: 🦖→🐉 🧙→🔮 🥷→🗡️ 🛸→👽 🧟→💀 🧯→🚒 🪑→💺 🧊→❄️
 */

import type { AchievementDef, GamificationSettings, Rarity } from "@/domain/types";

export const RARITY_LABEL: Record<Rarity, string> = {
  comum: "Comum",
  incomum: "Incomum",
  rara: "Rara",
  epica: "Épica",
  lendaria: "Lendária",
  mitica: "Mítica",
};

/** Cores por raridade (cinza, verde, azul, roxo, dourado; mítica = degradê animado). */
export const RARITY_COLOR: Record<Rarity, string> = {
  comum: "#94a3b8",
  incomum: "#4ade80",
  rara: "#60a5fa",
  epica: "#c084fc",
  lendaria: "#fbbf24",
  mitica: "#f472b6",
};

export const RARITY_ORDER: Rarity[] = ["comum", "incomum", "rara", "epica", "lendaria", "mitica"];

/** Títulos dos níveis evolutivos (0 = ainda sem vitória). */
export const LEVEL_TITLES = [
  "Recruta",
  "Junior 1",
  "O Terror dos Chamados",
  "Ninja da TI",
  "Lendário da TI",
  "Patrimônio do Danilo",
  "Guerreiro do Morais",
  "Caldeira",
  "Morais",
  "Entidade",
  "O GOAT dos Chamados",
];
const LEVEL_ICONS = ["🔰", "🥉", "🥈", "🥇", "🏅", "💎", "⚔️", "🔱", "👑", "🌌", "🐐"];
const LEVEL_RARITY: Rarity[] = ["comum", "comum", "incomum", "rara", "rara", "epica", "epica", "lendaria", "lendaria", "mitica", "mitica"];

export function levelTitle(level: number): string {
  return LEVEL_TITLES[Math.max(0, Math.min(LEVEL_TITLES.length - 1, level))]!;
}
export function levelIcon(level: number): string {
  return LEVEL_ICONS[Math.max(0, Math.min(LEVEL_ICONS.length - 1, level))]!;
}
export function levelRarity(level: number): Rarity {
  return LEVEL_RARITY[Math.max(0, Math.min(LEVEL_RARITY.length - 1, level))]!;
}

const b = (
  id: string,
  kind: AchievementDef["kind"],
  icon: string,
  name: string,
  description: string,
  rarity: Rarity,
  type: AchievementDef["rule"]["type"],
  params: Record<string, number | string> = {},
  negative = false,
): AchievementDef => ({ id, kind, icon, name, description, rarity, rule: { type, params }, negative, enabled: true, builtin: true });

export const BUILTIN_CATALOG: AchievementDef[] = [
  // ---- Emblemas diários: quantidade (só o maior aparece)
  b("juninho", "emblema", "🐣", "Juninho", "Fechou de 1 a 2 chamados no dia.", "comum", "dia_qtd", { min: 1 }),
  b("dinossauro", "emblema", "🐉", "Dinossauro da TI", "Fechou 3 chamados no dia.", "comum", "dia_qtd", { min: 3 }),
  b("mago", "emblema", "🔮", "Mago do Suporte", "Fechou 4 ou mais chamados no dia.", "incomum", "dia_qtd", { min: 4 }),
  b("ninja", "emblema", "🗡️", "Ninja dos Chamados", "Fechou 6 chamados no dia.", "rara", "dia_qtd", { min: 6 }),
  b("alienigena", "emblema", "👽", "Alienígena da TI", "Fechou 7 ou mais chamados no dia.", "epica", "dia_qtd", { min: 7 }),
  b("maquina", "emblema", "🔥", "Máquina de Chamados", "Fechou 10 ou mais chamados no dia.", "lendaria", "dia_qtd", { min: 10 }),
  // ---- Emblemas diários: comportamento
  b("tartaruga", "emblema", "🐢", "Tartaruga da TI", "Ficou mais de 3 horas entre dois chamados fechados no expediente.", "comum", "dia_lacuna", { horas: 3 }, true),
  b("fantasma", "emblema", "👻", "Fantasma", "Encerrou o expediente sem fechar nenhum chamado.", "comum", "dia_zero", {}, true),
  b("caos", "emblema", "🤑", "Agente do Caos", "Ultrapassou pelo menos 3 participantes no ranking no mesmo dia.", "epica", "dia_ultrapassou", { min: 3 }),
  b("flash", "emblema", "⚡", "The Flash da TI", "Fechou 3 chamados em até 30 minutos.", "rara", "dia_janela", { qtd: 3, minutos: 30 }),
  b("sobrevivente", "emblema", "💀", "Sobrevivente", "Fechou o primeiro chamado do dia na última hora do expediente.", "incomum", "dia_primeiro_ultima_hora", { minutos: 60 }),
  b("cafe", "emblema", "☕", "Movido a Café", "Fechou 5 chamados antes do meio-dia.", "rara", "dia_antes_hora", { qtd: 5, hora: "12:00" }),
  b("apagador", "emblema", "🚒", "Apagador de Incêndios", "Fechou 5 chamados em até 2 horas.", "rara", "dia_janela", { qtd: 5, minutos: 120 }),
  b("foguete", "emblema", "🚀", "Foguete da TI", "Saiu da última posição para a primeira no mesmo dia.", "lendaria", "dia_ultimo_ao_primeiro"),

  // ---- Medalhas evolutivas (níveis por vitórias)
  ...LEVEL_TITLES.slice(1).map((t, i) =>
    b("nivel-" + (i + 1), "nivel", LEVEL_ICONS[i + 1]!, t, "Alcançou o nível " + (i + 1) + " (" + (i + 1) + (i === 0 ? " vitória" : " vitórias") + " em sequência evolutiva).", LEVEL_RARITY[i + 1]!, "nivel", { nivel: i + 1 }),
  ),

  // ---- Medalhas positivas
  b("ficha-limpa", "medalha", "🛡️", "Ficha Limpa", "Nunca teve chamado rejeitado, depois de fechar pelo menos 10. Fica inativa se tiver uma rejeição.", "rara", "sem_rejeicao", { min: 10 }),
  b("sniper", "medalha", "🎯", "Sniper do Suporte", "Fechou 20 chamados seguidos sem nenhuma rejeição.", "epica", "sequencia_sem_rejeicao", { qtd: 20 }),
  b("clt-automatizado", "medalha", "🤖", "CLT Automatizado", "Fechou pelo menos 50 chamados válidos no total.", "incomum", "total_validos", { qtd: 50 }),
  b("centenario", "medalha", "💯", "Centenário da TI", "Fechou 100 chamados válidos no total.", "epica", "total_validos", { qtd: 100 }),
  b("colecionador", "medalha", "🏆", "Colecionador de Sextas", "Venceu 5 semanas (não precisam ser seguidas).", "lendaria", "vitorias_total", { qtd: 5 }),
  b("fenix", "medalha", "🐦", "Fênix do Suporte", "Voltou a vencer depois de 3 semanas sem vitórias.", "epica", "fenix", { semanas: 3 }),
  b("do-nada-ao-topo", "medalha", "📈", "Do Nada ao Topo", "Esteve em último na semana e terminou em primeiro.", "lendaria", "do_nada_ao_topo"),
  b("intocavel", "medalha", "🗿", "Intocável", "Venceu uma semana sem nenhum chamado rejeitado.", "rara", "intocavel"),
  b("funcionario-mes", "medalha", "💼", "Funcionário do Mês (Não Oficial)", "Terminou o mês com mais chamados válidos.", "lendaria", "mes"),

  // ---- Medalhas humorísticas / negativas (só diversão: não tiram pontos)
  b("ceo-retrabalho", "medalha", "🚫", "CEO do Retrabalho", "Teve 3 ou mais chamados rejeitados numa semana.", "incomum", "rejeitados_semana", { qtd: 3 }, true),
  b("clt-ferias", "medalha", "🏖️", "CLT de Férias", "Passou uma semana inteira trabalhada sem fechar chamados.", "rara", "semana_zerada", {}, true),
  b("guardiao-cadeira", "medalha", "💺", "Guardião da Cadeira", "Ficou 3 dias trabalhados seguidos sem fechar chamados.", "incomum", "dias_sem_fechar", { dias: 3 }, true),
  b("analista-youtube", "medalha", "📞", "Analista de Youtube", "Terminou 2 semanas trabalhadas seguidas sem fechar chamados.", "epica", "semanas_sem_fechar", { semanas: 2 }, true),
  b("eterno-vice", "medalha", "🥈", "Eterno Vice", "Terminou em segundo lugar por 3 semanas seguidas.", "rara", "vice_seguido", { semanas: 3 }, true),
  b("montanha-russa", "medalha", "🎢", "Montanha-Russa Shutdown", "Foi do primeiro lugar numa semana para o último na semana seguinte.", "epica", "montanha_russa", {}, true),
  b("modo-geladeira", "medalha", "❄️", "Modo Geladeira", "Perdeu 3 níveis evolutivos por falta de vitórias.", "rara", "niveis_perdidos", { niveis: 3 }, true),
  b("internet-discada", "medalha", "🐌", "Internet Discada", "Ganhou o emblema Tartaruga da TI em 5 dias diferentes.", "incomum", "emblema_repetido", { emblema: "tartaruga", dias: 5 }, true),
  b("ctrl-z", "medalha", "🔄", "CTRL + Z", "Teve 3 chamados rejeitados seguidos.", "incomum", "rejeitados_seguidos", { qtd: 3 }, true),
];

/** Modelos para o administrador criar conquistas novas (regras com números ajustáveis). */
export const RULE_TEMPLATES: Array<{ type: AchievementDef["rule"]["type"]; kind: AchievementDef["kind"]; label: string; params: Record<string, number | string> }> = [
  { type: "dia_qtd", kind: "emblema", label: "Emblema: fechar N chamados no dia", params: { min: 5 } },
  { type: "dia_janela", kind: "emblema", label: "Emblema: fechar N chamados em até X minutos", params: { qtd: 4, minutos: 60 } },
  { type: "dia_antes_hora", kind: "emblema", label: "Emblema: fechar N chamados antes de um horário", params: { qtd: 3, hora: "10:00" } },
  { type: "dia_ultrapassou", kind: "emblema", label: "Emblema: ultrapassar N pessoas no dia", params: { min: 2 } },
  { type: "total_validos", kind: "medalha", label: "Medalha: N chamados válidos no total", params: { qtd: 200 } },
  { type: "vitorias_total", kind: "medalha", label: "Medalha: N vitórias semanais", params: { qtd: 10 } },
  { type: "sequencia_vitorias", kind: "medalha", label: "Medalha: N vitórias seguidas", params: { qtd: 3 } },
  { type: "sequencia_sem_rejeicao", kind: "medalha", label: "Medalha: N chamados seguidos sem rejeição", params: { qtd: 50 } },
  { type: "rejeitados_semana", kind: "medalha", label: "Medalha (negativa): N rejeitados na semana", params: { qtd: 5 } },
];

/** Nomes legíveis dos parâmetros das regras (para o formulário do admin). */
export const PARAM_LABEL: Record<string, string> = {
  min: "Mínimo",
  qtd: "Quantidade de chamados",
  minutos: "Em até (minutos)",
  horas: "Mais de (horas)",
  hora: "Antes de (hora, HH:MM)",
  dias: "Dias",
  semanas: "Semanas",
  niveis: "Níveis",
  nivel: "Nível",
  emblema: "Emblema (id)",
};

export function createDefaultGamificationSettings(nowIso: string): GamificationSettings {
  return {
    id: "gamification-settings",
    workdays: [1, 2, 3, 4, 5],
    workStart: "08:00",
    workEnd: "18:00",
    holidays: [],
    tieBreak: "primeiro",
    decayGraceWeeks: 2,
    decayPerWeek: 1,
    maxLevel: 10,
    negativesEnabled: true,
    overrides: {},
    custom: [],
    updatedAt: nowIso,
  };
}

/** Catálogo efetivo = sistema + alterações do admin + criadas pelo admin. */
export function effectiveCatalog(s: GamificationSettings): AchievementDef[] {
  const base = BUILTIN_CATALOG.map((d) => {
    const o = s.overrides[d.id];
    if (!o) return d;
    return { ...d, ...o, rule: o.rule ? { type: d.rule.type, params: { ...d.rule.params, ...o.rule.params } } : d.rule };
  });
  return base.concat(s.custom.map((c) => ({ ...c, builtin: false })));
}
