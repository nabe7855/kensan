import { z } from "zod";
import { weightLooksOff } from "@/lib/condition";
import type { ContestBase } from "@/lib/contest";
import {
  carbsFromTarget,
  macrosFor,
  sumMacros,
  targetFor,
  type DayType,
  type Macros,
  type Target,
} from "@/lib/nutrition";
import { addDaysISO } from "@/lib/prep";
import { SET_TYPES, type SetType } from "@/lib/strength";
import { bodyweightOn, DEFAULT_REST_SEC, type ActiveWorkout } from "@/lib/workout";
import type { ToolResult } from "./coach-tools";
import { matchExercises } from "./match";
import {
  MORE_PROPOSAL_TOOLS,
  moreProposals,
  type ContestChangeProposal,
  type MoreSources,
  type NoteProposal,
  type RoutineProposal,
} from "./proposals-more";

/*
 * Records made from chat. The AI only proposes: a proposal is checked here, goes back with the
 * reply as a card, and nothing is stored until the person looks at it and presses save. The
 * save itself is the app's ordinary write as that person, so the AI never writes anything.
 */

/** How far back a record can be made from chat. Older days are edited on their own screens. */
export const PROPOSAL_DAYS = 7;
export const MAX_PROPOSALS = 3;
export const MAX_MEAL_ITEMS = 12;
export const MAX_GRAMS = 2000;
export const MAX_WORKOUT_EXERCISES = 15;
export const MAX_EXERCISE_SETS = 12;
/** Longer than this is not one workout (the app reads a longer gap as a break). */
export const MAX_WORKOUT_MIN = 180;
export const MIN_TARGET_KCAL = 800;
export const MAX_TARGET_KCAL = 8000;
/** A contest can be written this many days back or ahead. */
export const CONTEST_DAYS = 365 * 5;

const BOWELS = ["good", "normal", "bad"] as const;
const SALTS = ["low", "normal", "high"] as const;
const SCORE_KEYS = ["sleep", "mood", "energy", "hunger"] as const;

export type CheckinFields = {
  weight_kg?: number;
  sleep?: number;
  mood?: number;
  energy?: number;
  hunger?: number;
  bowel?: (typeof BOWELS)[number];
  salt_level?: (typeof SALTS)[number];
};
export type CheckinKey = keyof CheckinFields;
export const CHECKIN_KEYS: CheckinKey[] = ["weight_kg", ...SCORE_KEYS, "bowel", "salt_level"];

export type CheckinProposal = {
  id: string;
  kind: "checkin";
  date: string;
  fields: CheckinFields;
  /** What that day already has for the same items; saving replaces these. */
  current: CheckinFields;
  /** Set when the weight is far from the last one, so a typo gets a second look. */
  weight_note: string | null;
};

export type MealItem = {
  /** The id the item is saved under, fixed here so one proposal can't be saved twice. */
  id: string;
  food_id: string;
  name: string;
  grams: number;
  /** Per 100 g. */
  per100: Macros;
};

export type MealProposal = {
  id: string;
  kind: "meal";
  date: string;
  slot: string;
  /** HH:MM in Japan time, only when the person said it. */
  time: string | null;
  items: MealItem[];
  /** The slot already has a meal; the items are added to it, nothing is removed. */
  existing: { eaten: boolean; items: number } | null;
};

export type WorkoutSet = {
  id: string;
  set_type: SetType;
  /** The whole load: for a bodyweight set, body weight plus what was added. */
  weight_kg: number;
  reps: number;
  rir: number | null;
  /** Body weight inside `weight_kg`, for a bodyweight set. */
  bodyweight_kg: number | null;
};
export type WorkoutProposal = {
  id: string;
  kind: "workout";
  date: string;
  /** Fixed here, so opening the card twice can't make two workouts. */
  workout_id: string;
  /** HH:MM in Japan time and length in minutes, only when the person said them. */
  start: string | null;
  minutes: number | null;
  exercises: { exercise_id: string; name: string; sets: WorkoutSet[] }[];
  /** Workouts already recorded that day; this one is added beside them. */
  same_day: number;
  /** The body weight used for bodyweight sets, and the day it was recorded. */
  bodyweight: { kg: number; date: string } | null;
};

export type TargetRow = Macros & { day_type: DayType };
export type TargetProposal = {
  id: string;
  kind: "targets";
  /** The day the new target starts: the day it was proposed. */
  date: string;
  rows: TargetRow[];
  /** What each of those day types has now, when it has one. */
  current: TargetRow[];
  /** One sentence on why, shown on the card. */
  reason: string;
};

export type ContestProposal = { id: string; kind: "contest"; contest: ContestBase };

export type RecordProposal =
  | CheckinProposal
  | MealProposal
  | WorkoutProposal
  | TargetProposal
  | ContestProposal
  | NoteProposal
  | RoutineProposal
  | ContestChangeProposal;

export const DAY_TYPE_LABELS: Record<DayType, string> = { train: "トレ日", off: "オフ日" };

export const CHECKIN_LABELS: Record<CheckinKey, string> = {
  weight_kg: "体重",
  sleep: "睡眠",
  mood: "気分",
  energy: "活力",
  hunger: "空腹",
  bowel: "便通",
  salt_level: "前日の塩分",
};
export const BOWEL_LABELS: Record<(typeof BOWELS)[number], string> = {
  good: "良い",
  normal: "普通",
  bad: "悪い",
};
export const SALT_LABELS: Record<(typeof SALTS)[number], string> = {
  low: "少なめ",
  normal: "普通",
  high: "多め",
};

export function checkinValueLabel(key: CheckinKey, value: CheckinFields[CheckinKey]): string {
  if (value === undefined) return "—";
  if (key === "weight_kg") return `${(value as number).toFixed(1)} kg`;
  if (key === "bowel") return BOWEL_LABELS[value as (typeof BOWELS)[number]];
  if (key === "salt_level") return SALT_LABELS[value as (typeof SALTS)[number]];
  return `${value} / 5`;
}

const isDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const DateStr = z.string().refine(isDate).describe("YYYY-MM-DD。暦を使う");
const Score = z.number().int().min(1).max(5);

const CheckinInput = z.object({
  date: DateStr,
  weight_kg: z.number().min(20).max(300).optional().describe("朝の体重 kg"),
  sleep: Score.optional().describe("1（悪い）〜5（良い）"),
  mood: Score.optional().describe("1（悪い）〜5（良い）"),
  energy: Score.optional().describe("1（だるい）〜5（元気）"),
  hunger: Score.optional().describe("1（つらい）〜5（平気）"),
  bowel: z.enum(BOWELS).optional(),
  salt_level: z.enum(SALTS).optional().describe("前日の塩分の感覚"),
});

const MealInput = z.object({
  date: DateStr,
  slot: z.string().min(1).max(20).describe("食事の枠。下の「食事の枠」のどれか"),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional()
    .describe("食べた時刻 HH:MM。本人が言ったときだけ"),
  items: z
    .array(
      z.object({
        food_id: z.string().uuid().describe("search_foods の結果の food_id"),
        grams: z.number().min(1).max(MAX_GRAMS).describe("食べた量 g"),
      }),
    )
    .min(1)
    .max(MAX_MEAL_ITEMS),
});

const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const SET_TYPE_KEYS = SET_TYPES.map((t) => t.key) as [SetType, ...SetType[]];

const WorkoutInput = z.object({
  date: DateStr,
  start_time: Time.optional().describe("始めた時刻 HH:MM。本人が言ったときだけ"),
  minutes: z
    .number()
    .int()
    .min(5)
    .max(MAX_WORKOUT_MIN)
    .optional()
    .describe("かかった時間（分）。本人が言ったときだけ"),
  exercises: z
    .array(
      z.object({
        exercise: z.string().min(1).max(40).describe("種目名。本人の言い方のままでよい"),
        sets: z
          .array(
            z.object({
              weight_kg: z
                .number()
                .min(-200)
                .max(1000)
                .optional()
                .describe(
                  "重さ kg。bodyweight が true のときは加重分（補助なら負の数、なければ省く）",
                ),
              reps: z.number().int().min(1).max(200),
              rir: z.number().int().min(0).max(10).optional().describe("本人が言ったときだけ"),
              type: z
                .enum(SET_TYPE_KEYS)
                .optional()
                .describe("ウォームアップなど。言わなければ省く"),
              bodyweight: z
                .boolean()
                .optional()
                .describe("懸垂・ディップスなど、体重が負荷になるセットなら true"),
            }),
          )
          .min(1)
          .max(MAX_EXERCISE_SETS)
          .describe("1 セットずつ。「3 セット」と言われたら同じ内容を 3 つ"),
      }),
    )
    .min(1)
    .max(MAX_WORKOUT_EXERCISES),
});

const Grams = (max: number) => z.number().min(0).max(max);
const TargetInput = z.object({
  rows: z
    .array(
      z.object({
        day_type: z.enum(["train", "off"]).describe("train = トレ日、off = オフ日"),
        kcal: z.number().min(MIN_TARGET_KCAL).max(MAX_TARGET_KCAL),
        protein_g: Grams(500),
        fat_g: Grams(300),
      }),
    )
    .min(1)
    .max(2)
    .describe("変える日の種類ごとに 1 つ。炭水化物はアプリが残りから計算する"),
  reason: z.string().min(1).max(120).describe("なぜこの数字にするのかを一文で。カードに出る"),
});

const Short = (max: number) => z.string().trim().min(1).max(max);
const ContestInput = z.object({
  name: Short(60).describe("大会名"),
  date: DateStr,
  category: Short(40).optional().describe("出場カテゴリー。本人が言ったときだけ"),
  location: Short(60).optional().describe("場所。本人が言ったときだけ"),
  note: Short(300).optional(),
});

function toolSchema(input: z.ZodObject) {
  const { $schema: _schema, ...schema } = z.toJSONSchema(input, { io: "input" });
  void _schema;
  return { ...schema, type: "object" as const };
}

export const PROPOSAL_TOOLS = [
  {
    name: "propose_checkin",
    description:
      "本人が体重やコンディションを「記録して」と言ったとき、その内容の確認カードを出す。保存はされず、本人がカードで確かめて保存する。本人が言った項目だけを入れ、言っていない項目は入れない。1 日につき 1 回呼ぶ。",
    input_schema: toolSchema(CheckinInput),
  },
  {
    name: "propose_meal",
    description:
      "本人が食べたものを「記録して」と言ったとき、その食事の確認カードを出す。保存はされず、本人がカードで確かめて保存する。先に search_foods で食品を探し、その food_id を使う。見つからない食品は入れず、本人に伝える。量を言っていない食品は、聞き返すか、単位（1 個など）が分かるときだけその g を使う。",
    input_schema: toolSchema(MealInput),
  },
  {
    name: "propose_workout",
    description:
      "本人が、もう終えたトレーニングを「記録して」と言ったとき、その内容の確認カードを出す。保存はされず、本人がカードからトレーニング画面に開いて確かめ、そこで保存する。種目・重さ・回数・セット数は本人が言ったものだけ。重さや回数を言っていない種目は入れずに聞き返す。これからやる予定のメニューには使わない。",
    input_schema: toolSchema(WorkoutInput),
  },
  {
    name: "propose_targets",
    description:
      "本人が栄養目標（1 日のカロリー・たんぱく質・脂質）を「変えて」「設定して」と頼んだとき、新しい目標の確認カードを出す。保存はされず、本人がカードで確かめて保存する。数字は本人が言ったものか、アプリの数字（get_nutrition_targets など）から本人と決めたものだけ。先に get_nutrition_targets で今の目標を見る。",
    input_schema: toolSchema(TargetInput),
  },
  {
    name: "propose_contest",
    description:
      "本人が大会を「登録して」「追加して」と頼んだとき、その大会の確認カードを出す。保存はされず、本人がカードで確かめて保存する。大会名と日付は本人が言ったものだけ。すでにある大会の変更や削除には使わない（大会の画面を案内する）。",
    input_schema: toolSchema(ContestInput),
  },
  ...MORE_PROPOSAL_TOOLS,
];
export const PROPOSAL_TOOL_NAMES = PROPOSAL_TOOLS.map((t) => t.name);

export type CurrentCheckin = { date: string } & {
  [K in CheckinKey]?: CheckinFields[K] | string | null;
};
export type ProposalFood = Macros & { id: string; name: string };

export type ProposalSources = {
  /** Check-ins in [from, to], oldest first. */
  checkins: (from: string, to: string) => Promise<CurrentCheckin[]>;
  /** Meals of one day. */
  meals: (date: string) => Promise<{ slot: string; eaten_at: string | null; items: unknown[] }[]>;
  /** Foods the person can use (their own and the shared ones) among these ids. */
  foodsByIds: (ids: string[]) => Promise<ProposalFood[]>;
  /** Exercises the person can use (their own and the shared ones). */
  exercises: () => Promise<{ id: string; name_ja: string; name_en: string | null }[]>;
  /** How many workouts one day already has. */
  workoutsOn: (date: string) => Promise<number>;
  targets: () => Promise<Target[]>;
  contests: () => Promise<{ name: string; date: string }[]>;
} & MoreSources;

const r1 = (n: number) => Math.round(n * 10) / 10;
const NEXT =
  "保存したとは言わず、「下のカードを確かめて保存してください」と伝えてください。ここで、質問への答えを省かずに書いてください（前に書いた文は本人に表示されません）";

export function mealTotals(items: { grams: number; per100: Macros }[]): Macros {
  const t = sumMacros(items.map((i) => macrosFor(i.per100, i.grams)));
  return {
    kcal: Math.round(t.kcal),
    protein_g: r1(t.protein_g),
    fat_g: r1(t.fat_g),
    carb_g: r1(t.carb_g),
  };
}

/** Collects record proposals during one question. Checks them; never stores them. */
export function recordProposals(opts: {
  today: string;
  /** The person's meal slots. */
  slots: string[];
  sources: ProposalSources;
  newId?: () => string;
}) {
  const proposals: RecordProposal[] = [];
  const newId = opts.newId ?? (() => crypto.randomUUID());
  const no = (content: string): ToolResult => ({ content, isError: true, source: null });
  const earliest = addDaysISO(opts.today, -(PROPOSAL_DAYS - 1));

  function dateProblem(date: string): string | null {
    if (date > opts.today) return "先の日付の記録は作れません";
    if (date < earliest)
      return `チャットから記録できるのは ${PROPOSAL_DAYS} 日前までです。それより前は、その日の画面から直接入れるよう案内してください`;
    return null;
  }

  function clean(raw: unknown): Record<string, unknown> {
    return raw && typeof raw === "object"
      ? Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== null && v !== ""))
      : {};
  }

  async function checkin(raw: unknown): Promise<ToolResult> {
    const parsed = CheckinInput.safeParse(clean(raw));
    if (!parsed.success)
      return no("入力が正しくありません。体重は 20〜300 kg、評価は 1〜5 の整数です");
    const { date, ...given } = parsed.data;
    const problem = dateProblem(date);
    if (problem) return no(problem);
    const fields: CheckinFields = {};
    for (const key of CHECKIN_KEYS) {
      const v = given[key];
      if (v === undefined) continue;
      Object.assign(fields, { [key]: key === "weight_kg" ? r1(v as number) : v });
    }
    if (Object.keys(fields).length === 0) return no("記録する項目がありません");
    if (proposals.some((p) => p.kind === "checkin" && p.date === date))
      return no(`その日の体重・コンディションのカードはもう出しています。${NEXT}`);
    if (proposals.length >= MAX_PROPOSALS)
      return no(`カードは一度に ${MAX_PROPOSALS} 件までです。残りは次のメッセージで。${NEXT}`);

    const rows = await opts.sources.checkins(addDaysISO(date, -14), date);
    const row = rows.find((r) => r.date === date);
    const current: CheckinFields = {};
    for (const key of Object.keys(fields) as CheckinKey[]) {
      const v = row?.[key];
      if (v !== null && v !== undefined) Object.assign(current, { [key]: v });
    }
    const last = [...rows].reverse().find((r) => r.date < date && typeof r.weight_kg === "number");
    const lastKg = typeof last?.weight_kg === "number" ? last.weight_kg : null;
    const weight_note =
      fields.weight_kg !== undefined && lastKg !== null && weightLooksOff(fields.weight_kg, lastKg)
        ? `前回の記録（${lastKg.toFixed(1)} kg）と差があります。数字を確かめてください`
        : null;

    proposals.push({ id: newId(), kind: "checkin", date, fields, current, weight_note });
    const replaces = Object.keys(current).length > 0;
    return {
      content: `確認カードを回答の下に表示します。まだ保存されていません。${
        replaces ? "その日にはすでに記録があり、保存すると書き換わることもカードに出ます。" : ""
      }${weight_note ? "前回の体重と差があるので、数字を確かめるよう一言添えてください。" : ""}${NEXT}`,
      isError: false,
      source: null,
    };
  }

  async function meal(raw: unknown): Promise<ToolResult> {
    const parsed = MealInput.safeParse(clean(raw));
    if (!parsed.success)
      return no(
        `入力が正しくありません。food_id は search_foods の結果のもの、量は 1〜${MAX_GRAMS} g、${MAX_MEAL_ITEMS} 品までです`,
      );
    const { date, slot, time, items } = parsed.data;
    const problem = dateProblem(date);
    if (problem) return no(problem);
    if (!opts.slots.includes(slot))
      return no(`食事の枠は次のどれかにしてください：${opts.slots.join("、")}`);
    if (proposals.some((p) => p.kind === "meal" && p.date === date && p.slot === slot))
      return no(`その日のその枠のカードはもう出しています。${NEXT}`);
    if (proposals.length >= MAX_PROPOSALS)
      return no(`カードは一度に ${MAX_PROPOSALS} 件までです。残りは次のメッセージで。${NEXT}`);

    const foods = await opts.sources.foodsByIds([...new Set(items.map((i) => i.food_id))]);
    const byId = new Map(foods.map((f) => [f.id, f]));
    if (items.some((i) => !byId.has(i.food_id)))
      return no("search_foods の結果にない food_id があります。探し直してください");

    const day = await opts.sources.meals(date);
    const there = day.find((m) => m.slot === slot);
    const list: MealItem[] = items.map((i) => {
      const f = byId.get(i.food_id)!;
      return {
        id: newId(),
        food_id: f.id,
        name: f.name,
        grams: Math.round(i.grams),
        per100: { kcal: f.kcal, protein_g: f.protein_g, fat_g: f.fat_g, carb_g: f.carb_g },
      };
    });
    proposals.push({
      id: newId(),
      kind: "meal",
      date,
      slot,
      time: time ?? null,
      items: list,
      existing: there ? { eaten: there.eaten_at !== null, items: there.items.length } : null,
    });
    return {
      content: `確認カードを回答の下に表示します。まだ保存されていません。アプリが計算した合計：${JSON.stringify(
        mealTotals(list),
      )}。${there ? "その枠にはすでに食事があり、保存するとそこに追加されます。" : ""}${
        time ? "" : "食べた時刻はカードで本人が入れます。"
      }${NEXT}`,
      isError: false,
      source: null,
    };
  }

  const full = () =>
    proposals.length >= MAX_PROPOSALS
      ? no(`カードは一度に ${MAX_PROPOSALS} 件までです。残りは次のメッセージで。${NEXT}`)
      : null;

  async function workout(raw: unknown): Promise<ToolResult> {
    const parsed = WorkoutInput.safeParse(clean(raw));
    if (!parsed.success)
      return no(
        `入力が正しくありません。種目は ${MAX_WORKOUT_EXERCISES} 個まで、1 種目 ${MAX_EXERCISE_SETS} セットまで、回数は 1 以上、時間は 5〜${MAX_WORKOUT_MIN} 分です`,
      );
    const { date, start_time, minutes, exercises } = parsed.data;
    const problem = dateProblem(date);
    if (problem) return no(problem);
    if (proposals.some((p) => p.kind === "workout" && p.date === date))
      return no(`その日のトレーニングのカードはもう出しています。${NEXT}`);
    const limit = full();
    if (limit) return limit;

    const all = await opts.sources.exercises();
    const usesBody = exercises.some((e) => e.sets.some((s) => s.bodyweight));
    const body = usesBody
      ? bodyweightOn(
          (await opts.sources.checkins(addDaysISO(date, -14), date)).map((c) => ({
            date: c.date,
            weight_kg: typeof c.weight_kg === "number" ? c.weight_kg : null,
          })),
          date,
        )
      : null;
    if (usesBody && !body)
      return no(
        "体重の記録が直近 2 週間にないため、自重のセットの重さを決められません。先に体重を記録するか、トレーニング画面で入れるよう案内してください",
      );

    const list: WorkoutProposal["exercises"] = [];
    for (const e of exercises) {
      const hits = matchExercises(all, e.exercise);
      if (hits.length === 0)
        return no(
          `「${e.exercise}」に合う種目が登録されていません。別の呼び方がないか本人に聞くか、種目を先に追加するよう案内してください`,
        );
      if (hits.length > 1)
        return no(
          `「${e.exercise}」に合う種目が複数あります：${hits
            .slice(0, 6)
            .map((h) => h.name_ja)
            .join("、")}。どれか本人に確かめ、その名前で呼び直してください`,
        );
      const hit = hits[0]!;
      if (list.some((x) => x.exercise_id === hit.id))
        return no(`「${hit.name_ja}」が 2 回入っています。1 つにまとめてください`);
      const sets: WorkoutSet[] = [];
      for (const s of e.sets) {
        if (!s.bodyweight && s.weight_kg === undefined)
          return no(`「${hit.name_ja}」の重さが分かりません。本人に聞いてください`);
        const weight = s.bodyweight ? r1(body!.kg + (s.weight_kg ?? 0)) : r1(s.weight_kg!);
        if (weight < 0 || (s.bodyweight && weight <= 0))
          return no(`「${hit.name_ja}」の重さが正しくありません`);
        sets.push({
          id: newId(),
          set_type: s.type ?? "normal",
          weight_kg: weight,
          reps: s.reps,
          rir: s.rir ?? null,
          bodyweight_kg: s.bodyweight ? body!.kg : null,
        });
      }
      list.push({ exercise_id: hit.id, name: hit.name_ja, sets });
    }

    const same_day = await opts.sources.workoutsOn(date);
    proposals.push({
      id: newId(),
      kind: "workout",
      date,
      workout_id: newId(),
      start: start_time ?? null,
      minutes: minutes ?? null,
      exercises: list,
      same_day,
      bodyweight: body,
    });
    return {
      content: `確認カードを回答の下に表示します。まだ保存されていません。本人がカードからトレーニング画面に開き、そこで確かめて保存します。入れた種目：${list
        .map((x) => `${x.name}（${x.sets.length} セット）`)
        .join("、")}。${
        start_time && minutes ? "" : "始めた時刻とかかった時間は、カードで本人が入れます。"
      }${same_day > 0 ? "その日にはすでにトレーニングの記録があり、別の記録として追加されます。" : ""}${NEXT}`,
      isError: false,
      source: null,
    };
  }

  async function targets(raw: unknown): Promise<ToolResult> {
    const parsed = TargetInput.safeParse(clean(raw));
    if (!parsed.success)
      return no(
        `入力が正しくありません。カロリーは ${MIN_TARGET_KCAL}〜${MAX_TARGET_KCAL} kcal、理由は一文で入れてください`,
      );
    const { reason } = parsed.data;
    if (new Set(parsed.data.rows.map((r) => r.day_type)).size !== parsed.data.rows.length)
      return no("同じ日の種類が 2 回入っています");
    if (proposals.some((p) => p.kind === "targets"))
      return no(`栄養目標のカードはもう出しています。${NEXT}`);
    const limit = full();
    if (limit) return limit;

    const rows: TargetRow[] = [];
    for (const r of parsed.data.rows) {
      const row = targetRow(r.day_type, r.kcal, r.protein_g, r.fat_g);
      if (!row)
        return no(
          `${DAY_TYPE_LABELS[r.day_type]}は、たんぱく質と脂質だけでカロリーを超えています。数字を本人と確かめてください`,
        );
      rows.push(row);
    }
    const all = await opts.sources.targets();
    const current = rows
      .map((r) => targetFor(all, opts.today, r.day_type))
      .filter((t): t is Target => t !== null)
      .map(({ day_type, kcal, protein_g, fat_g, carb_g }) => ({
        day_type,
        kcal,
        protein_g,
        fat_g,
        carb_g,
      }));
    const same = (a: TargetRow, b: TargetRow) =>
      a.kcal === b.kcal && a.protein_g === b.protein_g && a.fat_g === b.fat_g;
    if (rows.every((r) => current.some((c) => c.day_type === r.day_type && same(c, r))))
      return no("今の目標と同じです。変えるところがありません");

    proposals.push({ id: newId(), kind: "targets", date: opts.today, rows, current, reason });
    return {
      content: `確認カードを回答の下に表示します。まだ保存されていません。アプリが計算した炭水化物：${rows
        .map((r) => `${DAY_TYPE_LABELS[r.day_type]} ${r.carb_g} g`)
        .join("、")}。保存すると今日からの目標になり、これまでの目標は履歴に残ります。${NEXT}`,
      isError: false,
      source: null,
    };
  }

  async function contest(raw: unknown): Promise<ToolResult> {
    const parsed = ContestInput.safeParse(clean(raw));
    if (!parsed.success) return no("入力が正しくありません。大会名と日付（YYYY-MM-DD）が必要です");
    const c = contestPayload({ id: newId(), ...parsed.data }, opts.today);
    if (!c) return no("大会の日付が離れすぎています。日付を本人に確かめてください");
    if (proposals.some((p) => p.kind === "contest" && p.contest.date === c.date))
      return no(`その日の大会のカードはもう出しています。${NEXT}`);
    const limit = full();
    if (limit) return limit;
    const there = await opts.sources.contests();
    if (there.some((x) => x.date === c.date && x.name.trim() === c.name))
      return no("同じ名前・同じ日の大会がすでに登録されています");
    proposals.push({ id: newId(), kind: "contest", contest: c });
    const sameDay = there.filter((x) => x.date === c.date).length;
    return {
      content: `確認カードを回答の下に表示します。まだ保存されていません。${
        sameDay > 0 ? "同じ日に別の大会が登録されています。そのことを一言伝えてください。" : ""
      }${c.date < opts.today ? "過去の日付なので、終わった大会として登録されます。" : ""}${NEXT}`,
      isError: false,
      source: null,
    };
  }

  const more = moreProposals({
    today: opts.today,
    proposals,
    push: (p) => proposals.push(p),
    newId,
    no,
    full,
    dateProblem,
    checkContest: (c) => contestPayload(c, opts.today),
    next: NEXT,
    sources: opts.sources,
  });

  // The coach runs the tool calls of one reply at the same time. Cards are made one after
  // another, so two calls for the same thing can't both pass the checks above.
  let queue: Promise<unknown> = Promise.resolve();
  function run(name: string, raw: unknown): Promise<ToolResult> {
    const next = queue.then(() => make(name, raw));
    queue = next;
    return next;
  }

  async function make(name: string, raw: unknown): Promise<ToolResult> {
    try {
      if (name === "propose_checkin") return await checkin(raw);
      if (name === "propose_meal") return await meal(raw);
      if (name === "propose_workout") return await workout(raw);
      if (name === "propose_targets") return await targets(raw);
      if (name === "propose_contest") return await contest(raw);
      if (more[name]) return await more[name](raw);
      return no("そのツールはありません");
    } catch (e) {
      console.error("proposal failed", name, e);
      return no("今の記録を読み込めず、カードを作れませんでした。少し時間をおくよう伝えてください");
    }
  }

  return { proposals, run };
}

/** The part of the prompt that says which slots meals go in. */
export const proposalNote = (slots: string[]) =>
  `食事の枠（propose_meal の slot はこの中から。時間帯や本人の言い方から選び、迷うなら聞く）: ${slots.join("、")}`;

/** What is written for a check-in card after the person's edits. Null when nothing is left. */
export function checkinPayload(fields: CheckinFields): CheckinFields | null {
  const parsed = CheckinInput.omit({ date: true }).safeParse(fields);
  if (!parsed.success) return null;
  const out = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined));
  return Object.keys(out).length ? (out as CheckinFields) : null;
}

/** When the meal was eaten, from the card's date and time. Null until a valid time is given. */
export function eatenAtISO(date: string, time: string | null): string | null {
  if (!time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !isDate(date)) return null;
  return new Date(`${date}T${time}:00+09:00`).toISOString();
}

/** Items of a meal card that can be saved: a real amount, within the limit. */
export function mealItemsValid(items: { grams: number }[]): boolean {
  return (
    items.length > 0 &&
    items.length <= MAX_MEAL_ITEMS &&
    items.every((i) => Number.isFinite(i.grams) && i.grams >= 1 && i.grams <= MAX_GRAMS)
  );
}

/** One day type's target the way the app sets it: kcal, P and F given, carbs filling the rest. */
export function targetRow(
  dayType: DayType,
  kcal: number,
  proteinG: number,
  fatG: number,
): TargetRow | null {
  const ok = (n: number, max: number) => Number.isFinite(n) && n >= 0 && n <= max;
  if (!ok(proteinG, 500) || !ok(fatG, 300)) return null;
  if (!Number.isFinite(kcal) || kcal < MIN_TARGET_KCAL || kcal > MAX_TARGET_KCAL) return null;
  if (proteinG * 4 + fatG * 9 > kcal) return null;
  return {
    day_type: dayType,
    kcal: Math.round(kcal),
    protein_g: r1(proteinG),
    fat_g: r1(fatG),
    carb_g: carbsFromTarget(Math.round(kcal), r1(proteinG), r1(fatG)),
  };
}

/** A contest that can be saved, after the person's edits. Null when a field is not usable. */
export function contestPayload(
  c: {
    id: string;
    name: string;
    date: string;
    category?: string | null;
    location?: string | null;
    note?: string | null;
  },
  today: string,
): ContestBase | null {
  const text = (v: string | null | undefined, max: number) => {
    const t = (v ?? "").trim();
    return t.length > max ? undefined : t || null;
  };
  const name = text(c.name, 60);
  const category = text(c.category, 40);
  const location = text(c.location, 60);
  const note = text(c.note, 300);
  if (!name || category === undefined || location === undefined || note === undefined) return null;
  if (!isDate(c.date)) return null;
  if (c.date < addDaysISO(today, -CONTEST_DAYS) || c.date > addDaysISO(today, CONTEST_DAYS))
    return null;
  return { id: c.id, name, date: c.date, category, location, note };
}

/**
 * The proposed workout as a finished one reopened for editing, so the workout screen checks and
 * saves it the way it saves any other. Each set's own time is unknown, so all of them carry the
 * finish time: nothing reads that as rest. Null until the start and length are usable.
 */
export function workoutDraft(
  p: WorkoutProposal,
  start: string | null,
  minutes: number | null,
  now: Date = new Date(),
): ActiveWorkout | null {
  const startedAt = eatenAtISO(p.date, start);
  if (!startedAt || minutes === null || !Number.isInteger(minutes)) return null;
  if (minutes < 5 || minutes > MAX_WORKOUT_MIN) return null;
  const end = new Date(startedAt).getTime() + minutes * 60_000;
  if (end > now.getTime()) return null;
  const endedAt = new Date(end).toISOString();
  return {
    id: p.workout_id,
    routineId: null,
    title: "トレーニング",
    startedAt,
    current: 0,
    rest: null,
    editing: { endedAt, savedSetIds: [] },
    exercises: p.exercises.map((e) => ({
      exerciseId: e.exercise_id,
      restSec: DEFAULT_REST_SEC,
      sets: e.sets.map((s) => ({
        id: s.id,
        setType: s.set_type,
        weight: String(s.weight_kg),
        reps: String(s.reps),
        rir: s.rir === null ? "" : String(s.rir),
        doneAt: endedAt,
        bw: s.bodyweight_kg,
      })),
    })),
  };
}
