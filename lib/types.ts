export type Topic = {
  id: number;
  ders: string;
  bolum: string;
  konu: string;
  ortalama_soru: number;
  toplam_6_sinav: number;
  ders_ici_yuzde: number;
  oncelik: "Yüksek" | "Orta" | "Düşük";
  dagilim: Record<string, number>;
  /** Kullanıcının kendi eklediği konu */
  custom?: boolean;
  /** Kullanıcı bu ortak konuyu gizlediyse (yalnızca includeHidden ile gelir) */
  hidden?: boolean;
  /** Kullanıcı yeniden adlandırdıysa özgün ad */
  original?: string;
};

export const CUSTOM_ID_START = 10000;

export const EXAMS = ["2026 Mart", "2025 Ağustos", "2025 Mart", "2024 Ağustos", "2024 Mart", "2023 Eylül"] as const;

/** Konu tekrarı adımı sayısı (ilk çalışma = 1. konu tekrarı, depoda calisma_at) */
export const TEKRAR_MAX = 6;
export const SORU_MAX = 4;

export const CHECKPOINTS = [
  "calisma",
  "tekrar1",
  "tekrar2",
  "tekrar3",
  "tekrar4",
  "tekrar5",
  "soru1",
  "soru2",
  "soru3",
  "soru4",
] as const;
export type Checkpoint = (typeof CHECKPOINTS)[number];

/**
 * Ekranda adımlar "k. konu tekrarı" / "k. soru tekrarı" diye görünür. Eski kayıtlar korunur:
 * ilk çalışma (calisma_at) = 1. konu tekrarı, tekrarN_at = (N+1). konu tekrarı.
 */
export const CHECKPOINT_LABEL: Record<Checkpoint, string> = {
  calisma: "1. konu tekrarı",
  tekrar1: "2. konu tekrarı",
  tekrar2: "3. konu tekrarı",
  tekrar3: "4. konu tekrarı",
  tekrar4: "5. konu tekrarı",
  tekrar5: "6. konu tekrarı",
  soru1: "1. soru tekrarı",
  soru2: "2. soru tekrarı",
  soru3: "3. soru tekrarı",
  soru4: "4. soru tekrarı",
};

/** Konu tekrarı sırası (1 tabanlı) → depodaki sütun. */
export const konuCol = (k: number): Checkpoint => (k <= 1 ? "calisma" : (`tekrar${k - 1}` as Checkpoint));

export type Progress = {
  topic_id: number;
  calisma_at: string | null;
  tekrar1_at: string | null;
  tekrar2_at: string | null;
  tekrar3_at: string | null;
  tekrar4_at: string | null;
  tekrar5_at: string | null;
  soru1_at: string | null;
  soru2_at: string | null;
  soru3_at: string | null;
  soru4_at: string | null;
  note: string;
};

export type PlanRow = {
  plan_date: string;
  slot: "sabah" | "aksam";
  position: 1 | 2;
  topic_id: number;
};

export function emptyProgress(topic_id: number): Progress {
  return {
    topic_id,
    calisma_at: null,
    tekrar1_at: null,
    tekrar2_at: null,
    tekrar3_at: null,
    tekrar4_at: null,
    tekrar5_at: null,
    soru1_at: null,
    soru2_at: null,
    soru3_at: null,
    soru4_at: null,
    note: "",
  };
}
