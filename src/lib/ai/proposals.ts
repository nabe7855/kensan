import { z } from "zod";
import { weightLooksOff } from "@/lib/condition";
import { macrosFor, sumMacros, type Macros } from "@/lib/nutrition";
import { addDaysISO } from "@/lib/prep";
import type { ToolResult } from "./coach-tools";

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

export type RecordProposal = CheckinProposal | MealProposal;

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
};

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

  async function run(name: string, raw: unknown): Promise<ToolResult> {
    try {
      if (name === "propose_checkin") return await checkin(raw);
      if (name === "propose_meal") return await meal(raw);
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
