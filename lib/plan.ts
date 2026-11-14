import { addDays } from "./dates";
import { konuCol, SORU_MAX, TEKRAR_MAX, type Checkpoint, type Progress } from "./types";

/**
 * Plan modeli. Birim = bir konu için tek bir işaretleme (bir konu tekrarı ya da bir soru tekrarı).
 * - Konu işi  = konu tekrarları (1. konu tekrarı = ilk çalışma)
 * - Soru işi  = soru tekrarları
 * Günlük hedef toplam birimdir; konu ve soru arasında bölünür. Bir hat bitince kapasitesi diğerine geçer.
 */

export type PlanSettings = {
  tekrar_count: number;
  soru_count: number;
  daily_goal: number;
  /** Günlük hedefin soru payı, yüzde. null = otomatik (iki hat aynı gün bitsin). */
  soru_share: number | null;
  days_per_week: number;
};

export const DEFAULT_SETTINGS: PlanSettings = {
  tekrar_count: 3,
  soru_count: 2,
  daily_goal: 4,
  soru_share: null,
  days_per_week: 7,
};

export const LIMITS = {
  tekrar: [0, TEKRAR_MAX],
  soru: [0, SORU_MAX],
  goal: [1, 20],
  days: [1, 7],
} as const;

const clampInt = (v: unknown, [lo, hi]: readonly [number, number], fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

export function clampSettings(s: Partial<PlanSettings> | null | undefined): PlanSettings {
  const d = DEFAULT_SETTINGS;
  return {
    tekrar_count: clampInt(s?.tekrar_count, LIMITS.tekrar, d.tekrar_count),
    soru_count: clampInt(s?.soru_count, LIMITS.soru, d.soru_count),
    daily_goal: clampInt(s?.daily_goal, LIMITS.goal, d.daily_goal),
    soru_share: s?.soru_share == null ? null : clampInt(s.soru_share, [0, 100], 50),
    days_per_week: clampInt(s?.days_per_week, LIMITS.days, d.days_per_week),
  };
}

/** `tekrar_count` = konu tekrarı sayısı; ilk çalışma 1. konu tekrarıdır (calisma_at). */
export const konuSteps = (s: PlanSettings): Checkpoint[] =>
  Array.from({ length: s.tekrar_count }, (_, i) => konuCol(i + 1));
export const soruSteps = (s: PlanSettings): Checkpoint[] =>
  Array.from({ length: s.soru_count }, (_, i) => `soru${i + 1}` as Checkpoint);
export const stepsFor = (s: PlanSettings): Checkpoint[] => [...konuSteps(s), ...soruSteps(s)];

/** Konu + soru adımlarının tamamı: "tamamlandı" haritası bunu kullanır. */
export const completionSteps = (s: PlanSettings): Checkpoint[] => stepsFor(s);

/**
 * Bir konu için ekranda gösterilecek adımlar: ayardaki adımlar + (ayardan fazla olsa bile)
 * verisi olan adımlar. Böylece ayar küçültülünce eski girdiler görünmez olmaz.
 */
export function visibleSteps(s: PlanSettings, p?: Progress): Checkpoint[] {
  const row = p as unknown as Record<string, string | null> | undefined;
  let konu = s.tekrar_count;
  for (let k = TEKRAR_MAX; k > konu; k--) if (row?.[`${konuCol(k)}_at`]) { konu = k; break; }
  let soru = s.soru_count;
  for (let k = SORU_MAX; k > soru; k--) if (row?.[`soru${k}_at`]) { soru = k; break; }
  return [
    ...Array.from({ length: konu }, (_, i) => konuCol(i + 1)),
    ...Array.from({ length: soru }, (_, i) => `soru${i + 1}` as Checkpoint),
  ];
}

export const stepDone = (p: Progress | undefined, cp: Checkpoint): boolean =>
  !!p?.[`${cp}_at` as const];

/**
 * Sınav ağırlıklı iş: her birim, konunun sınav ağırlığı (ortalama soru sayısı) kadar sayılır.
 * `gain[k]`: kalan işin ilk k birimi tamamlanınca eklenecek ağırlık. Kalan iş, uygulamanın önerdiği
 * sırayla yapılır: önce tüm konuların bir sonraki adımı (yüksek ağırlık önce), sonra bir sonrakisi...
 */
export type LineWeight = { total: number; done: number; gain: number[] };
export type Work = {
  konuTotal: number;
  konuDone: number;
  soruTotal: number;
  soruDone: number;
  w?: { konu: LineWeight; soru: LineWeight };
};

function lineWeight(weights: [number, number][], n: number, doneOf: (id: number) => number): LineWeight {
  let total = 0;
  let done = 0;
  const rest: [number, number][] = []; // [adım sırası, ağırlık]
  for (const [id, w] of weights) {
    const d = Math.min(n, doneOf(id));
    total += w * n;
    done += w * d;
    for (let j = d + 1; j <= n; j++) rest.push([j, w]);
  }
  rest.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const gain = [0];
  for (const [, w] of rest) gain.push(gain[gain.length - 1] + w);
  return { total, done, gain };
}

/**
 * `weights` (konu id → ağırlık) verilirse yalnızca bu konular sayılır (gizlenenler hariç)
 * ve sınav ağırlıklı yüzde hesaplanabilir.
 */
export function computeWork(
  topicCount: number,
  progress: Progress[],
  s: PlanSettings,
  weights?: Record<number, number>,
): Work {
  const ks = konuSteps(s);
  const ss = soruSteps(s);
  const byId = new Map(progress.map((p) => [p.topic_id, p]));
  const rows = weights ? progress.filter((p) => p.topic_id in weights) : progress;
  let konuDone = 0;
  let soruDone = 0;
  for (const p of rows) {
    for (const cp of ks) if (stepDone(p, cp)) konuDone++;
    for (const cp of ss) if (stepDone(p, cp)) soruDone++;
  }
  const work: Work = {
    konuTotal: topicCount * ks.length,
    konuDone,
    soruTotal: topicCount * ss.length,
    soruDone,
  };
  if (weights) {
    const list = Object.entries(weights).map(([id, w]) => [Number(id), w] as [number, number]);
    const count = (steps: Checkpoint[]) => (id: number) => steps.filter((cp) => stepDone(byId.get(id), cp)).length;
    work.w = {
      konu: lineWeight(list, ks.length, count(ks)),
      soru: lineWeight(list, ss.length, count(ss)),
    };
  }
  return work;
}

/** Kalan işin `units` birimi yapılınca kazanılan ağırlık (kesirli birim doğrusal ara değer). */
function gainAt(gain: number[], units: number): number {
  const u = Math.max(0, Math.min(gain.length - 1, units));
  const i = Math.floor(u + 1e-9);
  const f = u - i;
  return gain[i] + (i + 1 < gain.length ? f * (gain[i + 1] - gain[i]) : 0);
}

export type Projection = { konu: number[]; soru: number[] };

export const HORIZON = 1095; // gün

function soruShare(s: PlanSettings, remK: number, remS: number): number {
  if (remS <= 0) return 0;
  if (remK <= 0) return 1;
  if (s.soru_share != null) return s.soru_share / 100;
  return remS / (remK + remS);
}

/** Bugünden itibaren gün gün biriken birimler (i = 0 bugün). */
export function project(work: Work, s: PlanSettings, perDay: number, days = HORIZON): Projection {
  let k = work.konuDone;
  let so = work.soruDone;
  const konu = [k];
  const soru = [so];
  for (let i = 1; i <= days; i++) {
    const remK = Math.max(0, work.konuTotal - k);
    const remS = Math.max(0, work.soruTotal - so);
    if (perDay > 0 && remK + remS > 0) {
      const share = soruShare(s, remK, remS);
      let toS = Math.min(remS, perDay * share);
      let toK = Math.min(remK, perDay * (1 - share));
      let left = perDay - toS - toK;
      if (left > 1e-9) {
        const moreK = Math.min(remK - toK, left);
        toK += moreK;
        left -= moreK;
        toS += Math.min(remS - toS, left);
      }
      k += toK;
      so += toS;
    }
    konu.push(k);
    soru.push(so);
  }
  return { konu, soru };
}

export type LineKey = "konu" | "soru" | "birlesik";

export type Summary = {
  examDays: number;
  perDay: number;
  total: number;
  done: number;
  remaining: number;
  /** Şu anki yüzde */
  pct: Record<LineKey, number>;
  /** Sınav gününe tahmini yüzde */
  atExam: Record<LineKey, number>;
  /** Bugünden kaç gün sonra biter (ufuk içinde bitmiyorsa null) */
  finishDays: Record<LineKey, number | null>;
  /** Hepsini sınav gününe bitirmek için günlük birim */
  neededGoal: number;
  /** Sınavdan 14 gün önce bitirmek için günlük birim */
  neededGoalBuffer: number;
  /** İki hat aynı gün bitsin diye soru payı (yüzde) */
  autoSoruShare: number;
  series: Projection;
  /** Gün gün yüzde eğrisi (0 = bugün); `weighted` ise sınav ağırlıklı */
  curve: Record<LineKey, number[]>;
  weighted: boolean;
};

const pct = (done: number, total: number) => (total > 0 ? Math.min(100, (100 * done) / total) : 100);

export function summarize(
  work: Work,
  s: PlanSettings,
  o: { examDays: number; perDay?: number; weighted?: boolean },
): Summary {
  const perDay = o.perDay ?? (s.daily_goal * s.days_per_week) / 7;
  const series = project(work, s, perDay);
  const total = work.konuTotal + work.soruTotal;
  const done = work.konuDone + work.soruDone;
  const remK = Math.max(0, work.konuTotal - work.konuDone);
  const remS = Math.max(0, work.soruTotal - work.soruDone);
  const remaining = remK + remS;
  const comb = series.konu.map((v, i) => v + series.soru[i]);

  const weighted = !!work.w && o.weighted !== false;
  const curve: Record<LineKey, number[]> = { konu: [], soru: [], birlesik: [] };
  for (let i = 0; i < series.konu.length; i++) {
    if (weighted && work.w) {
      const { konu: wk, soru: ws } = work.w;
      const gk = gainAt(wk.gain, series.konu[i] - work.konuDone);
      const gs = gainAt(ws.gain, series.soru[i] - work.soruDone);
      curve.konu.push(pct(wk.done + gk, wk.total));
      curve.soru.push(pct(ws.done + gs, ws.total));
      curve.birlesik.push(pct(wk.done + gk + ws.done + gs, wk.total + ws.total));
    } else {
      curve.konu.push(pct(series.konu[i], work.konuTotal));
      curve.soru.push(pct(series.soru[i], work.soruTotal));
      curve.birlesik.push(pct(comb[i], total));
    }
  }
  const at = (i: number): Record<LineKey, number> => ({
    konu: curve.konu[i],
    soru: curve.soru[i],
    birlesik: curve.birlesik[i],
  });
  const first = (arr: number[], target: number): number | null => {
    if (target <= 0) return 0;
    const i = arr.findIndex((v) => v >= target - 1e-9);
    return i < 0 ? null : i;
  };

  const capacity = (days: number) => Math.max(1, days) * ((s.daily_goal > 0 ? s.days_per_week : 0) / 7);
  const need = (days: number) => (remaining <= 0 ? 0 : Math.ceil(remaining / capacity(days) - 1e-9));

  return {
    examDays: o.examDays,
    perDay,
    total,
    done,
    remaining,
    pct: at(0),
    atExam: at(Math.min(HORIZON, Math.max(0, o.examDays))),
    finishDays: {
      konu: first(series.konu, work.konuTotal),
      soru: first(series.soru, work.soruTotal),
      birlesik: first(comb, total),
    },
    neededGoal: need(o.examDays),
    neededGoalBuffer: need(o.examDays - 14),
    autoSoruShare: remaining > 0 ? Math.round((100 * remS) / remaining) : 0,
    series,
    curve,
    weighted,
  };
}

export const fmtDate = (dateStr: string, withYear = true): string =>
  new Date(dateStr + "T12:00:00").toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "long",
    ...(withYear ? { year: "numeric" } : {}),
  });

export const fmtShort = (dateStr: string): string =>
  new Date(dateStr + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "numeric" });

/** "206 gün · ~29 hafta · ~6,8 ay" */
export function durationLabel(days: number): string {
  const weeks = Math.round(days / 7);
  const months = (days / 30.44).toFixed(1).replace(".", ",");
  return `${days} gün · ~${weeks} hafta · ~${months} ay`;
}

export type Advice = { tone: "good" | "warn" | "info"; text: string };

export function buildAdvice(
  sum: Summary,
  s: PlanSettings,
  today: string,
  topicCount: number,
  actual: Summary | null,
  actualPerDay: number | null,
): Advice[] {
  const out: Advice[] = [];
  if (sum.remaining <= 0) {
    return [{ tone: "good", text: "Seçtiğin tüm adımlar tamamlandı." }];
  }
  const F = sum.finishDays.birlesik;

  if (F !== null && F <= sum.examDays) {
    out.push({
      tone: "good",
      text: `Bu tempoyla ${fmtDate(addDays(today, F))} günü bitirirsin, sınavdan ${sum.examDays - F} gün önce.`,
    });
    if (sum.examDays - F < 14) {
      out.push({
        tone: "info",
        text: `Sınavdan önce 2 haftalık tampon için günde ${sum.neededGoalBuffer} birim yap (şu an ${s.daily_goal}). Hasta olma, nöbet gibi kayıplara karşı güvence verir.`,
      });
    }
  } else {
    out.push({
      tone: "warn",
      text: `Bu tempoyla sınav gününe %${Math.round(sum.atExam.birlesik)} hazırlıkla girersin. Hepsini bitirmek için günde en az ${sum.neededGoal} birim gerekir (şu an ${s.daily_goal}).`,
    });
  }

  if (actual && actualPerDay !== null) {
    out.push({
      tone: actual.atExam.birlesik >= sum.atExam.birlesik - 1 ? "good" : "info",
      text: `Son 14 günde günde ortalama ${actualPerDay.toFixed(1).replace(".", ",")} birim yaptın (hedefin ${s.daily_goal}). Bu tempoyla sınav günü %${Math.round(actual.atExam.birlesik)}.`,
    });
  }

  const fk = sum.finishDays.konu;
  const fs = sum.finishDays.soru;
  if (s.soru_share != null && fk !== null && fs !== null && Math.abs(fk - fs) > 14 && s.soru_count > 0) {
    const weeks = Math.round(Math.abs(fk - fs) / 7);
    out.push({
      tone: "info",
      text: `Soru çözümü konu çalışmasından yaklaşık ${weeks} hafta ${fs < fk ? "önce" : "sonra"} bitiyor. Soru payını %${sum.autoSoruShare} yaparsan ikisi aynı gün biter (Otomatik).`,
    });
  }

  const perExtra = topicCount;
  if (sum.perDay > 0) {
    out.push({
      tone: "info",
      text: `Her ek tekrar ya da soru turu ${perExtra} birim ekler: bu tempoyla yaklaşık ${Math.round(perExtra / sum.perDay)} gün.`,
    });
  }
  return out;
}
