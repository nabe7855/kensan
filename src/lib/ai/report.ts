import { z } from "zod";
import type { DailyCondition } from "@/lib/condition";
import { targetFor, type Macros, type Target } from "@/lib/nutrition";
import { addDaysISO } from "@/lib/prep";
import { PAIN_AREAS } from "@/lib/safety";
import { kcalDelta } from "./checkin";

/*
 * A report for a week, a month or any period. The app works out every number; the AI only
 * reads them and writes the review. A period that is not over yet is reported as it stands
 * and marked as such, and what there are too few records to say is listed, not guessed.
 */

export const REPORT_KINDS = ["week", "month", "custom"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export type ReportPeriod = { kind: ReportKind; from: string; to: string };

/** About three months: long enough for a phase, short enough to read in one go. */
export const MAX_CUSTOM_DAYS = 92;
/** Reports a person can have the AI write in a day (JST). */
export const DAILY_REPORT_LIMIT = 6;
/** Bumped when the facts change shape, so only like is compared with like. */
export const FACTS_VERSION = 2;

const DAY = 86_400_000;
const ms = (date: string) => Date.parse(`${date}T00:00:00Z`);
const isDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(ms(s)) &&
  new Date(ms(s)).toISOString().slice(0, 10) === s;

export const daysBetween = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY);
export const periodDays = (p: { from: string; to: string }) => daysBetween(p.from, p.to) + 1;

/** Monday to Sunday around `date`. */
export function weekPeriod(date: string): ReportPeriod {
  const from = addDaysISO(date, -((new Date(ms(date)).getUTCDay() + 6) % 7));
  return { kind: "week", from, to: addDaysISO(from, 6) };
}

/** The calendar month around `date`. */
export function monthPeriod(date: string): ReportPeriod {
  const d = new Date(ms(date));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  return { kind: "month", from: `${date.slice(0, 7)}-01`, to: last.toISOString().slice(0, 10) };
}

/** The week or month before or after; a custom period moves by its own length. */
export function shiftPeriod(p: ReportPeriod, dir: -1 | 1): ReportPeriod {
  if (p.kind === "week") return weekPeriod(addDaysISO(p.from, 7 * dir));
  if (p.kind === "month") return monthPeriod(addDaysISO(dir < 0 ? p.from : p.to, dir));
  const n = periodDays(p) * dir;
  return { kind: "custom", from: addDaysISO(p.from, n), to: addDaysISO(p.to, n) };
}

/** What the period is compared with: the week or month before, or the same length just before. */
export const previousPeriod = (p: ReportPeriod) => shiftPeriod(p, -1);

export type PeriodStatus = "finished" | "in_progress" | "future";

export function periodStatus(p: { from: string; to: string }, today: string): PeriodStatus {
  return p.from > today ? "future" : p.to < today ? "finished" : "in_progress";
}

/** Days of the period that have a full day behind them: today is still being recorded. */
export function elapsedDays(p: { from: string; to: string }, today: string): number {
  const lastFull = addDaysISO(today, -1);
  const end = p.to < lastFull ? p.to : lastFull;
  return Math.max(0, daysBetween(p.from, end) + 1);
}

/** Why this period can't be reported, or null when it can. */
export function periodProblem(p: ReportPeriod, today: string): string | null {
  if (!isDate(p.from) || !isDate(p.to)) return "日付を選んでください";
  if (p.to < p.from) return "終わりの日は、始まりの日より後にしてください";
  if (p.from > today) return "まだ始まっていない期間です";
  if (periodDays(p) > MAX_CUSTOM_DAYS) return `期間は ${MAX_CUSTOM_DAYS} 日までにしてください`;
  if (p.kind === "week" && (weekPeriod(p.from).from !== p.from || periodDays(p) !== 7))
    return "週は月曜から日曜までです";
  if (
    p.kind === "month" &&
    (monthPeriod(p.from).from !== p.from || monthPeriod(p.from).to !== p.to)
  )
    return "月は 1 日から末日までです";
  return null;
}

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;

export function periodLabel(p: ReportPeriod): string {
  if (p.kind === "month") return `${Number(p.from.slice(0, 4))}年${Number(p.from.slice(5, 7))}月`;
  return `${md(p.from)}〜${md(p.to)}`;
}

export const KIND_LABELS: Record<ReportKind, string> = {
  week: "週",
  month: "月",
  custom: "期間指定",
};

const num = z.number().finite();
const avg = num.nullable();
const count = z.number().int().min(0).max(MAX_CUSTOM_DAYS);
const DateStr = z.string().refine(isDate);
const MacrosSchema = z.object({ kcal: num, protein_g: num, fat_g: num, carb_g: num });
const PainKey = z.enum(PAIN_AREAS.map((a) => a.key) as [string, ...string[]]);
const PART_KEYS = ["chest", "back", "shoulders", "arms", "legs", "abs"] as const;

export const ReportFactsSchema = z
  .object({
    v: z.literal(FACTS_VERSION),
    kind: z.enum(REPORT_KINDS),
    from: DateStr,
    to: DateStr,
    days: z.number().int().min(1).max(MAX_CUSTOM_DAYS),
    /** Full days of the period so far. Less than `days` while the period is still going. */
    elapsed_days: count,
    partial: z.boolean(),
    phase: z.enum(["bulk", "maintain", "cut"]),
    prep: z.object({ days_to_contest: z.number().int(), target_loss_pct_per_week: num }).nullable(),
    weight: z.object({
      avg,
      prev_avg: avg,
      days: count,
      prev_days: count,
      /** Period average against the period before, % of body weight. Negative is a loss. */
      change_pct: avg,
      /** Week averages inside the period, oldest first. */
      weeks: z.array(z.object({ week_start: DateStr, avg: num, days: count })).max(15),
      /** Change per week between the first and last week with enough weigh-ins, %. */
      rate_pct_per_week: avg,
    }),
    nutrition: z.object({
      days_logged: count,
      avg: MacrosSchema.nullable(),
      target_avg: MacrosSchema.nullable(),
    }),
    training: z.object({
      sessions: z.number().int().min(0).max(400),
      hard_sets: z.number().int().min(0).max(20000),
      prev_hard_sets: z.number().int().min(0).max(20000),
      /** Hard sets by body part, by prime mover. */
      parts: z
        .array(z.object({ part: z.enum(PART_KEYS), sets: z.number().int().min(0).max(20000) }))
        .max(PART_KEYS.length),
    }),
    condition: z.object({
      days: count,
      hunger: avg,
      sleep: avg,
      mood: avg,
      energy: avg,
      prev_sleep: avg,
      prev_mood: avg,
      prev_energy: avg,
      rhr: avg,
      prev_rhr: avg,
    }),
    pain: z.array(z.object({ area: PainKey, days: count.min(1) })).max(9),
    safety: z.object({
      level: z.enum(["none", "watch", "caution"]),
      signals: z.array(z.string().regex(/^[a-z_:]{1,30}$/)).max(12),
    }),
  })
  .refine(
    (f) =>
      f.to >= f.from &&
      periodDays(f) === f.days &&
      f.elapsed_days <= f.days &&
      f.partial === f.elapsed_days < f.days &&
      (f.kind !== "week" || (f.days === 7 && weekPeriod(f.from).from === f.from)) &&
      (f.kind !== "month" || monthPeriod(f.from).to === f.to),
  );
export type ReportFacts = z.infer<typeof ReportFactsSchema>;

export const ReportResultSchema = z.object({
  summary: z
    .string()
    .describe(
      "対象の期間の全体像を 2〜3 文で。「今週」「先週」「今月」ではなく「この期間」と書く。数字は facts にあるものだけを使う",
    ),
  points: z
    .array(
      z.object({
        area: z.enum(["体重", "食事", "トレーニング", "コンディション", "痛み"]),
        text: z.string().describe("1〜2 文。facts の数字を根拠にした事実と解釈"),
      }),
    )
    .describe(
      "気づいた点。データがない分野と、分析できなかったことに挙がった分野は書かない。最大 4 つ",
    ),
  actions: z
    .array(
      z.object({
        text: z.string().describe("この期間のあとにやること。具体的に 1 文"),
        reason: z.string().describe("そう提案する根拠を facts から 1 文"),
      }),
    )
    .describe("次への提案。最大 3 つ"),
  adjustment_note: z
    .string()
    .nullable()
    .describe("kcal_delta が 0 以外のときだけ、その調整の理由を 1〜2 文で。0 のときは null"),
});
export type ReportResult = z.infer<typeof ReportResultSchema>;

const mean = (xs: number[]) =>
  xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null;
const within = (date: string, p: { from: string; to: string }) => date >= p.from && date <= p.to;

export type ReportInput = {
  period: ReportPeriod;
  today: string;
  phase: "bulk" | "maintain" | "cut";
  prep: { contestDate: string; weeklyRatePct: number } | null;
  /** The period and the one before it. */
  checkins: (DailyCondition & {
    weight_kg: number | null;
    rhr: number | null;
    pain_areas?: string[] | null;
  })[];
  /** Eaten macros by date. */
  macros: Record<string, Macros>;
  targets: Target[];
  workouts: { date: string; hardSets: number }[];
  /** Hard sets by body part within the period. */
  parts: { part: string; sets: number }[];
  safety: { level: "none" | "watch" | "caution"; signals: { key: string }[] };
};

/** Fewest recorded days for an average to stand for the period: about every other day. */
export const enoughDays = (days: number) => Math.max(2, Math.ceil(days / 2));
/** Weigh-ins a week needs before its average is used for the pace. */
const MIN_WEEK_WEIGHINS = 3;

/** Turns the records of a period (and the one before) into the facts of its report. */
export function buildReportFacts(input: ReportInput): ReportFacts {
  const { period, today } = input;
  const days = periodDays(period);
  const elapsed = elapsedDays(period, today);
  const prevPeriod = previousPeriod(period);
  // Today is still being recorded, so the period is read up to yesterday.
  const seen = { from: period.from, to: addDaysISO(period.from, Math.max(elapsed, 1) - 1) };
  const inSeen = (d: string) => elapsed > 0 && within(d, seen);

  const cur = input.checkins.filter((c) => inSeen(c.date));
  const prev = input.checkins.filter((c) => within(c.date, prevPeriod));
  const values = (
    rows: typeof cur,
    key: "weight_kg" | "rhr" | "hunger" | "sleep" | "mood" | "energy",
  ) => rows.map((r) => r[key]).filter((v): v is number => v != null);

  const w = values(cur, "weight_kg");
  const pw = values(prev, "weight_kg");
  const wAvg = mean(w);
  const pwAvg = mean(pw);

  const byWeek = new Map<string, number[]>();
  for (const c of cur) {
    if (c.weight_kg == null) continue;
    const start = weekPeriod(c.date).from;
    byWeek.set(start, [...(byWeek.get(start) ?? []), c.weight_kg]);
  }
  const weeks = [...byWeek]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week_start, xs]) => ({ week_start, avg: mean(xs)!, days: xs.length }));
  const solid = weeks.filter((x) => x.days >= MIN_WEEK_WEIGHINS);
  const first = solid[0];
  const last = solid[solid.length - 1];
  const rate =
    first && last && first !== last
      ? Math.round(
          (((last.avg - first.avg) / first.avg) * 100 * 100) /
            (daysBetween(first.week_start, last.week_start) / 7),
        ) / 100
      : null;

  const dates = Array.from({ length: elapsed }, (_, i) => addDaysISO(period.from, i));
  const trained = new Set(input.workouts.map((x) => x.date));
  const logged = dates.filter((d) => (input.macros[d]?.kcal ?? 0) > 0);
  const avgMacros = (list: Macros[]): Macros | null =>
    list.length
      ? {
          kcal: Math.round(list.reduce((s, m) => s + m.kcal, 0) / list.length),
          protein_g: Math.round(list.reduce((s, m) => s + m.protein_g, 0) / list.length),
          fat_g: Math.round(list.reduce((s, m) => s + m.fat_g, 0) / list.length),
          carb_g: Math.round(list.reduce((s, m) => s + m.carb_g, 0) / list.length),
        }
      : null;
  // The targets of the same days that were logged, so the two averages cover the same days.
  const targets = logged
    .map((d) => targetFor(input.targets, d, trained.has(d) ? "train" : "off"))
    .filter((t): t is Target => t != null);

  const sets = (p: { from: string; to: string }, only: (d: string) => boolean) =>
    input.workouts
      .filter((x) => within(x.date, p) && only(x.date))
      .reduce((s, x) => s + x.hardSets, 0);

  const pain = new Map<string, number>();
  for (const c of cur) for (const a of c.pain_areas ?? []) pain.set(a, (pain.get(a) ?? 0) + 1);

  return {
    v: FACTS_VERSION,
    kind: period.kind,
    from: period.from,
    to: period.to,
    days,
    elapsed_days: elapsed,
    partial: elapsed < days,
    phase: input.phase,
    prep:
      // A contest that is over is no longer something to count down to.
      input.prep && input.prep.contestDate >= period.from
        ? {
            days_to_contest: daysBetween(period.to, input.prep.contestDate),
            target_loss_pct_per_week: input.prep.weeklyRatePct,
          }
        : null,
    weight: {
      avg: wAvg,
      prev_avg: pwAvg,
      days: w.length,
      prev_days: pw.length,
      change_pct:
        wAvg != null && pwAvg != null ? Math.round(((wAvg - pwAvg) / pwAvg) * 10000) / 100 : null,
      weeks,
      rate_pct_per_week: rate,
    },
    nutrition: {
      days_logged: logged.length,
      avg: avgMacros(logged.map((d) => input.macros[d]!)),
      target_avg: avgMacros(targets),
    },
    training: {
      sessions: input.workouts.filter((x) => inSeen(x.date)).length,
      hard_sets: sets(period, inSeen),
      prev_hard_sets: sets(prevPeriod, () => true),
      parts: PART_KEYS.map((part) => ({
        part,
        sets: input.parts.find((x) => x.part === part)?.sets ?? 0,
      })),
    },
    condition: {
      days: cur.filter((c) => c.sleep != null || c.mood != null || c.energy != null).length,
      hunger: mean(values(cur, "hunger")),
      sleep: mean(values(cur, "sleep")),
      mood: mean(values(cur, "mood")),
      energy: mean(values(cur, "energy")),
      prev_sleep: mean(values(prev, "sleep")),
      prev_mood: mean(values(prev, "mood")),
      prev_energy: mean(values(prev, "energy")),
      rhr: mean(values(cur, "rhr")),
      prev_rhr: mean(values(prev, "rhr")),
    },
    pain: [...pain]
      .filter(([a]) => PAIN_AREAS.some((p) => p.key === a))
      .map(([area, d]) => ({ area, days: d })),
    safety: {
      level: input.safety.level,
      signals: input.safety.signals.map((s) => s.key).filter((k) => /^[a-z_:]{1,30}$/.test(k)),
    },
  };
}

export type Gap = {
  area: "期間" | "体重" | "食事" | "トレーニング" | "コンディション";
  text: string;
};

/** What this report cannot say, and why, worked out from the facts alone. */
export function reportGaps(f: ReportFacts): Gap[] {
  const out: Gap[] = [];
  const need = enoughDays(f.elapsed_days);
  if (f.partial)
    out.push({
      area: "期間",
      text: `まだ途中の期間です（${f.days} 日のうち ${f.elapsed_days} 日分）。期間が終わると数字は変わります`,
    });
  if (f.elapsed_days === 0) return out;

  if (f.weight.days === 0) out.push({ area: "体重", text: "体重の記録がありません" });
  else if (f.weight.days < need)
    out.push({
      area: "体重",
      text: `体重の記録が ${f.weight.days} 日分で、平均として読むには少なめです（${need} 日から）`,
    });
  else if (f.weight.prev_days < enoughDays(f.days))
    out.push({
      area: "体重",
      text: `前の期間の体重の記録が ${f.weight.prev_days} 日分のため、前の期間との変化は出していません`,
    });

  if (f.nutrition.days_logged === 0) out.push({ area: "食事", text: "食事の記録がありません" });
  else if (f.nutrition.days_logged < need)
    out.push({
      area: "食事",
      text: `食事の記録が ${f.nutrition.days_logged} 日分で、平均として読むには少なめです（${need} 日から）`,
    });
  else if (!f.nutrition.target_avg)
    out.push({ area: "食事", text: "栄養の目標が未設定のため、目標との比較はしていません" });

  if (f.training.sessions === 0)
    out.push({ area: "トレーニング", text: "トレーニングの記録がありません" });

  if (f.condition.days === 0)
    out.push({ area: "コンディション", text: "コンディションの記録がありません" });
  else if (f.condition.days < need)
    out.push({
      area: "コンディション",
      text: `コンディションの記録が ${f.condition.days} 日分で、平均として読むには少なめです（${need} 日から）`,
    });
  return out;
}

/** The change against the period before, only when both sides have enough weigh-ins. */
export function trustedChangePct(f: ReportFacts): number | null {
  if (f.weight.days < enoughDays(f.elapsed_days) || f.weight.prev_days < enoughDays(f.days))
    return null;
  return f.weight.change_pct;
}

/** The rule-based calorie change, only for a week that is over. */
export function reportKcalDelta(f: ReportFacts): number {
  return f.kind === "week" && !f.partial ? kcalDelta(f) : 0;
}

/** True when the records behind a saved report are no longer what they were. */
export function factsChanged(saved: unknown, current: ReportFacts): boolean {
  const parsed = ReportFactsSchema.safeParse(saved);
  // An older shape can't be compared; saying nothing is better than a false alarm.
  if (!parsed.success) return false;
  return JSON.stringify(parsed.data) !== JSON.stringify(ReportFactsSchema.parse(current));
}

/** One version per period: the newest. `rows` must be newest first. */
export function latestPerPeriod<
  T extends { kind: string; period_start: string; period_end: string },
>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const key = `${r.kind}|${r.period_start}|${r.period_end}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
