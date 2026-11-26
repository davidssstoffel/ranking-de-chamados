/**
 * Modelos de domínio do Smart Wall Calendar.
 *
 * Convenções:
 * - `DateKey` é uma data de calendário "YYYY-MM-DD" no fuso configurado
 *   (não é um instante UTC). Ex.: "2026-11-23".
 * - `TimeOfDay` é "HH:mm" em 24 h no fuso configurado. Ex.: "09:30".
 * - `IsoInstant` é um instante absoluto ISO 8601 em UTC (Date#toISOString).
 * - Toda entidade persistida tem `id`, `createdAt` e `updatedAt`.
 */

export type DateKey = string;
export type TimeOfDay = string;
export type IsoInstant = string;
export type EntityId = string;

export interface BaseEntity {
  id: EntityId;
  createdAt: IsoInstant;
  updatedAt: IsoInstant;
}

// ---------------------------------------------------------------------------
// Colaboradores e aniversários
// ---------------------------------------------------------------------------

export interface Collaborator extends BaseEntity {
  fullName: string;
  displayName: string;
  /** Aniversário sem ano — a idade nunca é calculada nem exibida. */
  birthdayMonth: number; // 1..12
  birthdayDay: number; // 1..31
  department: string;
  jobTitle?: string;
  /** Mensagem personalizada exibida na tela de comemoração. */
  birthdayMessage?: string;
  /** Referência ao registro em `avatars` (Blob no IndexedDB). Sempre estático. */
  avatarId?: EntityId;
  /**
   * Avatar animado opcional (WebP animado, GIF, APNG ou vídeo MP4/WebM),
   * exibido só na tela de comemoração. `avatarId` guarda o primeiro quadro,
   * usado nas listas e no painel (economiza CPU).
   */
  animatedAvatar?: AnimatedAvatarInfo;
  /** Foto de referência opcional (também Blob em `avatars`). */
  referencePhotoId?: EntityId;
  active: boolean;
}

/** Enquadramento aplicado na exibição (o arquivo animado é guardado intacto). */
export interface MediaFraming {
  zoom: number;
  x: number;
  y: number;
}

export interface AnimatedAvatarInfo {
  /** Registro em `avatars` com o arquivo original. */
  id: EntityId;
  media: "image" | "video";
  width: number;
  height: number;
  framing: MediaFraming;
}

export type StoredMime =
  | "image/png"
  | "image/jpeg"
  | "image/webp"
  | "image/gif"
  | "image/apng"
  | "video/mp4"
  | "video/webm";

/** Imagem/vídeo armazenado como Blob no IndexedDB (nunca no repositório Git). */
export interface AvatarRecord extends BaseEntity {
  collaboratorId: EntityId;
  kind: "avatar" | "referencia" | "animado";
  mimeType: StoredMime;
  width: number;
  height: number;
  sizeBytes: number;
  blob: Blob;
}

// ---------------------------------------------------------------------------
// Configurações
// ---------------------------------------------------------------------------

export type ThemeMode = "dark" | "light";

export interface AppSettings {
  id: "app";
  timeZone: string;
  theme: ThemeMode;
  /** Desliga pulsação, confetes e transições (tablets lentos). */
  reducedMotion: boolean;
  /**
   * Faixa de horas cheias em que a comemoração de aniversário aparece
   * (inclusiva). Padrão 0–23 = o dia todo, como na especificação; pode ser
   * restringida ao expediente (ex.: 8–18).
   */
  celebrationStartHour: number;
  celebrationEndHour: number;
  updatedAt: IsoInstant;
}

// ---------------------------------------------------------------------------
// Ranking de chamados
// ---------------------------------------------------------------------------

/** Participante do ranking semanal de chamados fechados. */
export interface RankingParticipant extends BaseEntity {
  name: string;
  /** Usa o avatar deste colaborador (se houver). */
  collaboratorId?: EntityId;
  /** Avatar próprio (AvatarRecord com collaboratorId = id do participante). */
  avatarId?: EntityId;
  /**
   * "recorte": foto PNG sem fundo (pessoa recortada) — no pódio aparece solta,
   * sem círculo nem borda. Ausente: avatar redondo.
   */
  photoStyle?: "recorte";
  /** Cor de destaque (#RRGGBB) usada quando não há avatar e na barra da lista. */
  color: string;
  active: boolean;
  sortOrder: number;
}

/**
 * Um lançamento no ranking: +1, −1 ou um ajuste (quando se digita o total).
 * O placar é a SOMA dos lançamentos da semana — assim dois aparelhos podem
 * lançar ao mesmo tempo sem um apagar o do outro na sincronização.
 */
export interface RankingEntry extends BaseEntity {
  participantId: EntityId;
  /** Semana a que pertence (ver engines/ranking.ts: data do sábado de início). */
  weekKey: DateKey;
  delta: number;
  /** "rejeitado": chamado rejeitado (delta −1) — aparece como destaque da pessoa. */
  kind?: "rejeitado";
}

export interface RankingSettings {
  id: "ranking-settings";
  title: string;
  /** Sexta-feira: a partir desta hora mostra os parabéns ao vencedor. */
  congratsHour: number;
  updatedAt: IsoInstant;
}

// ---------------------------------------------------------------------------
// Gamificação (emblemas, medalhas, níveis) — ver docs/GAMIFICACAO.md
// ---------------------------------------------------------------------------

export type Rarity = "comum" | "incomum" | "rara" | "epica" | "lendaria" | "mitica";
export type AchievementKind = "emblema" | "medalha" | "nivel";

/** Tipos de regra que o motor sabe avaliar (o administrador ajusta os números). */
export type RuleType =
  // emblemas diários
  | "dia_qtd" // fechou ≥ min no dia (grupo exclusivo: mostra só o maior)
  | "dia_lacuna" // passou > horas entre dois chamados no expediente
  | "dia_zero" // terminou o expediente sem fechar nenhum
  | "dia_ultrapassou" // ultrapassou ≥ min pessoas no dia
  | "dia_janela" // qtd chamados em até minutos
  | "dia_primeiro_ultima_hora" // primeiro chamado nos últimos minutos do expediente
  | "dia_antes_hora" // qtd chamados antes da hora
  | "dia_ultimo_ao_primeiro" // saiu do último para o primeiro lugar no dia
  // medalhas
  | "nivel" // alcançou o nível evolutivo
  | "sem_rejeicao" // ≥ min chamados e nunca teve rejeição (fica inativa se tiver)
  | "sequencia_sem_rejeicao" // qtd chamados seguidos sem rejeição
  | "total_validos" // qtd chamados válidos no total
  | "vitorias_total" // qtd vitórias semanais (não precisam ser seguidas)
  | "sequencia_vitorias" // qtd vitórias seguidas
  | "fenix" // venceu após ≥ semanas sem vencer
  | "do_nada_ao_topo" // foi o último na semana e terminou em 1º
  | "intocavel" // venceu a semana sem nenhuma rejeição
  | "mes" // mais chamados válidos no mês
  | "rejeitados_semana" // ≥ qtd rejeitados numa semana
  | "rejeitados_seguidos" // qtd rejeições seguidas
  | "semana_zerada" // semana inteira trabalhada sem fechar chamados
  | "dias_sem_fechar" // dias trabalhados seguidos sem fechar
  | "semanas_sem_fechar" // semanas trabalhadas seguidas sem fechar
  | "vice_seguido" // 2º lugar em semanas seguidas
  | "montanha_russa" // 1º numa semana, último na seguinte
  | "niveis_perdidos" // perdeu ≥ niveis por falta de vitórias
  | "emblema_repetido"; // ganhou o emblema X em ≥ dias diferentes

export interface AchievementRule {
  type: RuleType;
  params: Record<string, number | string>;
}

export interface AchievementDef {
  id: string;
  kind: AchievementKind;
  rule: AchievementRule;
  name: string;
  /** Emoji compatível com Android 7 (Unicode ≤ 9). */
  icon: string;
  description: string;
  rarity: Rarity;
  /** Conquista "negativa"/humorística (pode ser desligada em bloco). */
  negative?: boolean;
  enabled: boolean;
  /** Vem do sistema (pode editar, não pode apagar). */
  builtin: boolean;
}

export interface GamificationSettings {
  id: "gamification-settings";
  /** Dias úteis (0 = domingo … 6 = sábado). */
  workdays: number[];
  workStart: TimeOfDay;
  workEnd: TimeOfDay;
  holidays: DateKey[];
  /** Desempate do campeão (e da ordem do ranking). */
  tieBreak: "primeiro" | "menos-rejeitados";
  /** Semanas sem vencer até começar a perder nível; níveis perdidos a cada semana depois disso. */
  decayGraceWeeks: number;
  decayPerWeek: number;
  maxLevel: number;
  negativesEnabled: boolean;
  /** Alterações nas conquistas do sistema (nome, ícone, números, raridade, ativa). */
  overrides: Record<string, Partial<Pick<AchievementDef, "name" | "icon" | "description" | "rarity" | "enabled" | "rule">>>;
  /** Conquistas criadas pelo administrador. */
  custom: AchievementDef[];
  updatedAt: IsoInstant;
}

/** Férias, folga, afastamento: dias que não contam para conquistas negativas nem perda de nível. */
export interface Absence extends BaseEntity {
  participantId: EntityId;
  from: DateKey;
  to: DateKey;
  reason: "ferias" | "folga" | "afastamento" | "outro";
  note?: string;
}

/** Registro de auditoria e correções manuais (nunca é alterado depois de criado). */
export interface GamificationAudit extends BaseEntity {
  action: "revogar" | "conceder" | "reprocessar" | "configurar" | "desfazer";
  participantId?: EntityId;
  achievementId?: string;
  /** Ocorrência afetada (revogar) ou registro desfeito (desfazer). */
  targetKey?: string;
  day?: DateKey;
  weekKey?: DateKey;
  reason: string;
}

/**
 * Última versão do pacote da nuvem que este aparelho juntou (base da junção
 * de 3 vias). `state` é um CloudState (ver src/cloud/state.ts).
 */
export interface CloudBaseRecord {
  id: "cloud-base";
  etag: string | null;
  state: unknown;
  syncedAt: IsoInstant;
}

// ---------------------------------------------------------------------------
// Estado mínimo persistido para recuperar o ciclo de comemorações
// ---------------------------------------------------------------------------

export interface CelebrationState {
  id: "celebration";
  /** Chave da janela fechada manualmente: "YYYY-MM-DDTHH" (hora cheia). */
  dismissedWindowKey?: string;
  updatedAt: IsoInstant;
}
