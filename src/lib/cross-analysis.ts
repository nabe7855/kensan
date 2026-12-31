import { contextKey, contextOf } from "./load-context";
import { addDaysISO } from "./prep";
import { jstDate, type Session } from "./sessions";
import { estimated1RM } from "./strength";

/*
 * Looks at two kinds of records side by side (food and next morning's weight, sleep and
 * training, …). Everything here is a comparison of averages between groups of days: it can
 * show that two things moved together, never that one caused the other, and it says nothing
 * until there are enough days to compare.
 */

export const MIN_PAIRS = 14;
export const MIN_GROUP = 4;

export type CrossCheckin = {
  date: string;
  weight_kg: number | null;
  sleep: number | null;
  mood: number | null;
  energy: number | null;
  bowel: string | null;
  salt_level: string | null;
};

export type CrossMeal = {
  date: string;
  eaten_at: string | null;
  items: {
    grams: number;
    food: { kcal: number; carb_g: number; sodium_mg?: number | null };
  }[];
};

export type DayFacts = {
  date: string;
  weightKg: number | null;
  sleep: number | null;
  mood: number | null;
  energy: number | null;
  bowel: string | null;
  /** How salty the day before felt, recorded this morning. */
  saltFelt: string | null;
  /** Null when no meal was recorded as eaten that day. */
  kcal: number | null;
  carbG: number | null;
  /** Minutes after 00:00 (JST) of the day's last meal; past midnight goes over 1440. */
  lastMealMin: number | null;
  trained: boolean;
  hardSets: number;
  /** Estimated 1RM against the last time each exercise was done the same way, averaged (%). */
  e1rmChangePct: number | null;
};

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};
const isHard = (s: { set_type: string; reps: number | null }) =>
  s.set_type !== "warmup" && (s.reps ?? 0) > 0;

/** Per training day: hard sets and how the estimated 1RM moved against last time. */
export function trainingByDay(sessions: Pick<Session, "started_at" | "gym_id" | "sets">[]) {
  const lastBest = new Map<string, number>();
  const days = new Map<string, { hardSets: number; changes: number[] }>();
  for (const s of [...sessions].sort((a, b) => a.started_at.localeCompare(b.started_at))) {
    const best = new Map<string, number>();
    for (const x of s.sets.filter(isHard)) {
      // Records at another gym (machines) or written another way are not comparable.
      const key = `${x.exercise_id}|${contextKey(
        contextOf({ gym_id: s.gym_id ?? null, load_mode: x.load_mode }, x.exercise?.equipment),
      )}`;
      const e = estimated1RM(x.weight_kg ?? 0, x.reps ?? 0);
      if (e > (best.get(key) ?? 0)) best.set(key, e);
    }
    const date = jstDate(s.started_at);
    const day = days.get(date) ?? { hardSets: 0, changes: [] };
    day.hardSets += s.sets.filter(isHard).length;
    for (const [key, e] of best) {
      const prev = lastBest.get(key);
      if (prev) day.changes.push(((e - prev) / prev) * 100);
      lastBest.set(key, e);
    }
    days.set(date, day);
  }
  return days;
}

/** One row per calendar day in [from, to]; whatever was not recorded stays null. */
export function dayFacts(input: {
  from: string;
  to: string;
  checkins: CrossCheckin[];
  meals: CrossMeal[];
  sessions: Pick<Session, "started_at" | "gym_id" | "sets">[];
}): DayFacts[] {
  const checkin = new Map(input.checkins.map((c) => [c.date, c]));
  const training = trainingByDay(input.sessions);
  const eaten = input.meals.filter((m) => m.eaten_at !== null && m.items.length > 0);
  const out: DayFacts[] = [];
  for (let d = input.from; d <= input.to && out.length < 1000; d = addDaysISO(d, 1)) {
    const c = checkin.get(d);
    const meals = eaten.filter((m) => m.date === d);
    const items = meals.flatMap((m) => m.items);
    const start = Date.parse(`${d}T00:00:00+09:00`);
    const times = meals
      .map((m) => Math.floor((Date.parse(m.eaten_at!) - start) / 60_000))
      .filter((min) => min >= 0 && min < 48 * 60);
    const t = training.get(d);
    out.push({
      date: d,
      weightKg: c?.weight_kg ?? null,
      sleep: c?.sleep ?? null,
      mood: c?.mood ?? null,
      energy: c?.energy ?? null,
      bowel: c?.bowel ?? null,
      saltFelt: c?.salt_level ?? null,
      kcal: meals.length ? items.reduce((n, i) => n + (i.food.kcal * i.grams) / 100, 0) : null,
      carbG: meals.length ? items.reduce((n, i) => n + (i.food.carb_g * i.grams) / 100, 0) : null,
      lastMealMin: times.length ? Math.max(...times) : null,
      trained: !!t,
      hardSets: t?.hardSets ?? 0,
      e1rmChangePct: t ? mean(t.changes) : null,
    });
  }
  return out;
}

export type CrossGroup = { label: string; days: number; mean: number | null };

export type CrossFinding = {
  key: string;
  title: string;
  /** What the numbers are, e.g. "翌朝の体重の変化". */
  outcome: string;
  unit: string;
  groups: CrossGroup[];
  pairs: number;
  enough: boolean;
  /** Whether the gap between groups stands out from the day-to-day scatter. */
  clear: boolean;
  summary: string;
  basis: string;
};

type Pair = { group: string; value: number };

const signed = (n: number, digits: number) =>
  `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(round(n, digits)).toFixed(digits)}`;

function compare(
  def: {
    key: string;
    title: string;
    outcome: string;
    unit: string;
    digits: number;
    /** Outcomes that are changes read better with a sign. */
    signed?: boolean;
    order: string[];
    basis: string;
  },
  pairs: Pair[],
): CrossFinding {
  const groups = def.order.map((label) => {
    const values = pairs.filter((p) => p.group === label).map((p) => p.value);
    const m = mean(values);
    return { label, days: values.length, mean: m === null ? null : round(m, def.digits), values };
  });
  const usable = groups.filter((g) => g.days >= MIN_GROUP);
  const enough = pairs.length >= MIN_PAIRS && usable.length >= 2;
  const show = (n: number) =>
    `${def.signed ? signed(n, def.digits) : round(n, def.digits).toFixed(def.digits)}${def.unit}`;
  let clear = false;
  let summary: string;
  if (!enough) {
    summary = `比べるには記録が足りません（今 ${pairs.length} 日分。合計 ${MIN_PAIRS} 日、比べるグループごとに ${MIN_GROUP} 日から）`;
  } else {
    const sorted = [...usable].sort((a, b) => b.mean! - a.mean!);
    const hi = sorted[0]!;
    const lo = sorted.at(-1)!;
    // The scatter inside the groups: a gap smaller than half of it is not worth pointing at.
    const spread = Math.sqrt(
      usable.reduce(
        (sum, g) => sum + g.values.reduce((s, v) => s + (v - mean(g.values)!) ** 2, 0),
        0,
      ) / Math.max(1, usable.reduce((n, g) => n + g.days, 0) - usable.length),
    );
    const gap = hi.mean! - lo.mean!;
    clear = gap > 0 && gap >= spread * 0.5;
    summary = clear
      ? `「${hi.label}」は平均 ${show(hi.mean!)}、「${lo.label}」は平均 ${show(lo.mean!)} でした（差 ${round(gap, def.digits).toFixed(def.digits)}${def.unit}）。`
      : `グループの間の差は小さく（最大 ${round(gap, def.digits).toFixed(def.digits)}${def.unit}）、日ごとのばらつきに埋もれる大きさです。`;
  }
  return {
    key: def.key,
    title: def.title,
    outcome: def.outcome,
    unit: def.unit,
    groups: groups.map(({ label, days, mean: m }) => ({ label, days, mean: m })),
    pairs: pairs.length,
    enough,
    clear,
    summary,
    basis: def.basis,
  };
}

const BOWEL: Record<string, string> = { good: "良い", normal: "普通", bad: "悪い" };
const SALT: Record<string, string> = { low: "少なめ", normal: "普通", high: "多め" };
const SLEEP = ["1〜2（悪い）", "3（普通）", "4〜5（良い）"];
const sleepGroup = (n: number) => (n <= 2 ? SLEEP[0]! : n === 3 ? SLEEP[1]! : SLEEP[2]!);
const LOW = "少なめ";
const HIGH = "多め";

export function crossFindings(days: DayFacts[]): CrossFinding[] {
  const at = new Map(days.map((d) => [d.date, d]));
  const next = (d: DayFacts) => at.get(addDaysISO(d.date, 1));
  const prev = (d: DayFacts) => at.get(addDaysISO(d.date, -1));
  const pairs = (f: (d: DayFacts) => Pair | null | undefined | false) =>
    days.flatMap((d) => {
      const p = f(d);
      return p ? [p] : [];
    });
  const gram = (n: number | null) => (n === null ? "—" : String(Math.round(n)));

  const carbMid = median(days.flatMap((d) => (d.carbG !== null ? [d.carbG] : [])));
  const carbGroup = (g: number) => (carbMid !== null && g >= carbMid ? HIGH : LOW);
  const setMid = median(days.filter((d) => d.trained).map((d) => d.hardSets));
  const OFF = "オフの日";
  const FEW = "セット少なめ";
  const MANY = "セット多め";

  return [
    compare(
      {
        key: "carb_weight",
        title: "炭水化物と翌朝の体重",
        outcome: "翌朝の体重の変化",
        unit: "kg",
        digits: 2,
        signed: true,
        order: [LOW, HIGH],
        basis: `食事を記録した日を、自分の炭水化物の中央値（${gram(carbMid)}g）で 2 つに分け、その日の朝と翌朝の体重の差を平均しました。炭水化物は水分を抱えるため、翌朝の増減の多くは水分の動きです。`,
      },
      pairs((d) => {
        const n = next(d);
        return (
          d.carbG !== null &&
          d.weightKg !== null &&
          n?.weightKg != null && { group: carbGroup(d.carbG), value: n.weightKg - d.weightKg }
        );
      }),
    ),
    compare(
      {
        key: "salt_weight",
        title: "前日の塩分と体重",
        outcome: "前日の朝からの体重の変化",
        unit: "kg",
        digits: 2,
        signed: true,
        order: [SALT.low!, SALT.normal!, SALT.high!],
        basis:
          "朝に記録した「前日の塩分の感覚」ごとに、前日の朝からの体重の差を平均しました。塩分による増減は水分で、脂肪の増減ではありません。",
      },
      pairs((d) => {
        const p = prev(d);
        const label = d.saltFelt ? SALT[d.saltFelt] : undefined;
        return (
          !!label &&
          d.weightKg !== null &&
          p?.weightKg != null && { group: label, value: d.weightKg - p.weightKg }
        );
      }),
    ),
    compare(
      {
        key: "bowel_weight",
        title: "便通と体重",
        outcome: "前日の朝からの体重の変化",
        unit: "kg",
        digits: 2,
        signed: true,
        order: [BOWEL.good!, BOWEL.normal!, BOWEL.bad!],
        basis: "朝に記録した便通ごとに、前日の朝からの体重の差を平均しました。",
      },
      pairs((d) => {
        const p = prev(d);
        const label = d.bowel ? BOWEL[d.bowel] : undefined;
        return (
          !!label &&
          d.weightKg !== null &&
          p?.weightKg != null && { group: label, value: d.weightKg - p.weightKg }
        );
      }),
    ),
    compare(
      {
        key: "lastmeal_sleep",
        title: "最後の食事の時刻と睡眠",
        outcome: "翌朝の睡眠の評価（1〜5）",
        unit: "",
        digits: 1,
        order: ["20 時より前", "20〜22 時", "22 時以降"],
        basis:
          "その日の最後の食事を記録した時刻で 3 つに分け、翌朝に付けた睡眠の評価を平均しました。寝た時刻は記録していないため、就寝までの時間ではなく時計の時刻で分けています。",
      },
      pairs((d) => {
        const n = next(d);
        if (d.lastMealMin === null || n?.sleep == null) return null;
        const group =
          d.lastMealMin < 20 * 60
            ? "20 時より前"
            : d.lastMealMin < 22 * 60
              ? "20〜22 時"
              : "22 時以降";
        return { group, value: n.sleep };
      }),
    ),
    compare(
      {
        key: "sleep_training",
        title: "睡眠とトレーニング",
        outcome: "推定1RM の前回比",
        unit: "%",
        digits: 1,
        signed: true,
        order: SLEEP,
        basis:
          "トレーニングした日を、その朝の睡眠の評価で分け、同じ種目の前回と比べた推定1RM の変化（その日の種目の平均）を平均しました。ジムや重さの書き方が違う記録とは比べていません。",
      },
      pairs(
        (d) =>
          d.sleep !== null &&
          d.e1rmChangePct !== null && { group: sleepGroup(d.sleep), value: d.e1rmChangePct },
      ),
    ),
    compare(
      {
        key: "carb_training",
        title: "前日の炭水化物とトレーニング",
        outcome: "推定1RM の前回比",
        unit: "%",
        digits: 1,
        signed: true,
        order: [LOW, HIGH],
        basis: `トレーニングした日を、前日の炭水化物が自分の中央値（${gram(carbMid)}g）より多いか少ないかで分け、推定1RM の前回比を平均しました。`,
      },
      pairs((d) => {
        const p = prev(d);
        return (
          d.e1rmChangePct !== null &&
          p?.carbG != null && { group: carbGroup(p.carbG), value: d.e1rmChangePct }
        );
      }),
    ),
    compare(
      {
        key: "load_energy",
        title: "前日のトレーニング量と翌朝の活力",
        outcome: "翌朝の活力（1〜5）",
        unit: "",
        digits: 1,
        order: [OFF, FEW, MANY],
        basis: `前日がオフか、ハードセットが自分の中央値（${gram(setMid)} セット）より少ないか多いかで分け、翌朝の活力を平均しました。`,
      },
      pairs((d) => {
        const n = next(d);
        if (n?.energy == null) return null;
        const group = !d.trained ? OFF : setMid !== null && d.hardSets > setMid ? MANY : FEW;
        return { group, value: n.energy };
      }),
    ),
  ];
}

export type GoodBadRow = {
  label: string;
  unit: string;
  good: number | null;
  bad: number | null;
};

export const MIN_GOOD_BAD = 5;

/** What days that felt good had in common, next to days that felt bad. */
export function goodBadDays(days: DayFacts[]) {
  const at = new Map(days.map((d) => [d.date, d]));
  const score = (d: DayFacts) => mean([d.mood, d.energy].flatMap((v) => (v === null ? [] : [v])));
  const good = days.filter((d) => (score(d) ?? 0) >= 4);
  const bad = days.filter((d) => {
    const s = score(d);
    return s !== null && s <= 2;
  });
  const prev = (d: DayFacts) => at.get(addDaysISO(d.date, -1));
  const row = (
    label: string,
    unit: string,
    digits: number,
    value: (d: DayFacts) => number | null | undefined,
  ): GoodBadRow => {
    const of = (list: DayFacts[]) => {
      const m = mean(
        list.flatMap((d) => {
          const v = value(d);
          return v == null ? [] : [v];
        }),
      );
      return m === null ? null : round(m, digits);
    };
    return { label, unit, good: of(good), bad: of(bad) };
  };
  const clock = (min: number) => round(min / 60, 1);
  return {
    goodDays: good.length,
    badDays: bad.length,
    enough: good.length >= MIN_GOOD_BAD && bad.length >= MIN_GOOD_BAD,
    rows: [
      row("その朝の睡眠", "/5", 1, (d) => d.sleep),
      row("前日の摂取カロリー", "kcal", 0, (d) => prev(d)?.kcal),
      row("前日の炭水化物", "g", 0, (d) => prev(d)?.carbG),
      row("前日の最後の食事", "時", 1, (d) => {
        const m = prev(d)?.lastMealMin;
        return m == null ? null : clock(m);
      }),
      row("前日にトレーニングした割合", "%", 0, (d) => {
        const p = prev(d);
        return p ? (p.trained ? 100 : 0) : null;
      }),
    ],
    basis:
      "気分と活力の平均が 4 以上の日を「良い日」、2 以下の日を「悪い日」として、それぞれの日の睡眠と前日の記録を平均しました。",
  };
}

export const CROSS_CAUTION =
  "一緒に動いているように見えるだけで、原因とは限りません。記録していないこと（仕事、体調、気温など）の影響も混ざります。";
