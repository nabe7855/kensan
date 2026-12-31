import { z } from "zod";
import {
  contestDetails,
  type Contest,
  type ContestBase,
  type ContestDetails,
  type Routine,
} from "@/lib/contest";
import type { ToolResult } from "./coach-tools";
import { matchExercises } from "./match";

/*
 * More records made from chat: a note, a pre-contest routine item, and a change to a contest
 * that already exists. Like the others, these are only proposed here and saved by the person.
 */

export const NOTE_LIMITS = { day: 140, exercise: 120 } as const;
export const MAX_ROUTINE_DAYS = 120;
export const ROUTINE_TITLE_MAX = 60;

export type NoteProposal = {
  id: string;
  kind: "note";
  /** The text the note becomes when saved. For a day, what was there is kept in front. */
  text: string;
  /** What is there now, when there is something. */
  current: string | null;
} & (
  | { target: "day"; date: string }
  | { target: "exercise"; exercise_id: string; exercise_name: string }
);

export type RoutineProposal = { id: string; kind: "routine"; routine: Routine };

export type ContestChange = Partial<Omit<ContestBase, "id" | "note"> & ContestDetails>;
export type ContestChangeKey = keyof ContestChange;
export const CONTEST_CHANGE_KEYS: ContestChangeKey[] = [
  "name",
  "date",
  "category",
  "location",
  "goal",
  "target_weight_kg",
  "result",
  "stage_weight_kg",
  "reflection",
];
export const CONTEST_CHANGE_LABELS: Record<ContestChangeKey, string> = {
  name: "大会名",
  date: "日付",
  category: "カテゴリー",
  location: "場所",
  goal: "目標",
  target_weight_kg: "目標体重",
  result: "結果",
  stage_weight_kg: "当日の体重",
  reflection: "振り返り",
};
/** Written only once the contest day has come. */
const AFTER_KEYS: ContestChangeKey[] = ["result", "stage_weight_kg", "reflection"];

export type ContestChangeProposal = {
  id: string;
  kind: "contest_change";
  contest_id: string;
  /** The contest as it is called and dated now, for the card's heading. */
  name: string;
  date: string;
  /** Only the items that change: what they are now, and what they become. */
  before: ContestChange;
  changes: ContestChange;
};

const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Short = (max: number) => z.string().trim().min(1).max(max);
const Kg = z.number().min(20).max(300);

const NoteInput = z.object({
  target: z.enum(["day", "exercise"]).describe("day = その日のメモ、exercise = 種目のメモ"),
  date: DateStr.optional().describe("target が day のとき。その日の日付"),
  exercise: Short(60).optional().describe("target が exercise のとき。種目名（本人の言い方で）"),
  text: Short(300).describe("メモの内容。本人の言葉のまま"),
});

const RoutineInput = z.object({
  title: Short(ROUTINE_TITLE_MAX).describe("やること。例：ポージング練習 30 分"),
  days_before: z.number().int().min(0).max(MAX_ROUTINE_DAYS).describe("大会の何日前か。当日は 0"),
  daily: z.boolean().optional().describe("その日から大会まで毎日やるなら true。1 回だけなら省く"),
});

const ContestChangeInput = z.object({
  contest: Short(60).describe("変える大会の、今の名前（一部でもよい）"),
  contest_date: DateStr.optional().describe("同じ名前の大会が複数あるとき、今の日付"),
  name: Short(60).optional(),
  date: DateStr.optional(),
  category: Short(40).optional(),
  location: Short(60).optional(),
  goal: Short(300).optional(),
  target_weight_kg: Kg.optional(),
  result: Short(100).optional(),
  stage_weight_kg: Kg.optional(),
  reflection: Short(2000).optional(),
});

function toolSchema(input: z.ZodObject) {
  const { $schema: _schema, ...schema } = z.toJSONSchema(input, { io: "input" });
  void _schema;
  return { ...schema, type: "object" as const };
}

export const MORE_PROPOSAL_TOOLS = [
  {
    name: "propose_note",
    description:
      "本人が「メモして」「メモに残して」と頼んだとき、メモの確認カードを出す。保存はされず、本人がカードで確かめて保存する。その日のメモ（体調や出来事）は target を day に、種目のメモ（シートの位置、フォームの気づきなど）は exercise にする。内容は本人の言葉のままにし、付け足さない。覚えておいてほしい好みや事情（長期記憶）には使わない。",
    input_schema: toolSchema(NoteInput),
  },
  {
    name: "propose_contest_routine",
    description:
      "本人が大会前のルーティン（「大会の 7 日前からポージング練習を毎日」など、大会の何日前に何をするか）を「登録して」「追加して」と頼んだとき、その確認カードを出す。保存はされず、本人がカードで確かめて保存する。ルーティンはすべての大会に共通。何日前かを本人が言っていないときは聞き返す。トレーニングのメニューには使わない。",
    input_schema: toolSchema(RoutineInput),
  },
  {
    name: "propose_contest_change",
    description:
      "本人が、すでに登録してある大会の内容（大会名・日付・カテゴリー・場所・目標・目標体重・結果・当日の体重・振り返り）を「変えて」「直して」「入れて」と頼んだとき、変更の確認カードを出す。保存はされず、本人がカードで変更前と変更後を確かめて保存する。変える項目だけを入れる。結果・当日の体重・振り返りは、大会の日を過ぎてから。大会の削除や、項目を空にすることには使わない（大会の画面を案内する）。",
    input_schema: toolSchema(ContestChangeInput),
  },
];

/** A note as it is saved: trimmed, one line for an exercise, within the limit. */
export function noteText(target: "day" | "exercise", text: string): string | null {
  const t = (target === "exercise" ? text.replace(/\s+/g, " ") : text).trim();
  return t && t.length <= NOTE_LIMITS[target] ? t : null;
}

/**
 * What a day's note becomes: the new line after what is there, so nothing written before is
 * lost. Null when the two don't fit together; the person then shortens it on the card's screen.
 */
export function joinDayNote(current: string | null, text: string): string | null {
  const old = current?.trim() ?? "";
  if (!old) return noteText("day", text);
  if (old.split("\n").some((line) => line.trim() === text.trim())) return null;
  return noteText("day", `${old}\n${text.trim()}`);
}

export function routinePayload(r: {
  id: string;
  title: string;
  days_before: number;
  daily: boolean;
}): Routine | null {
  const title = r.title.trim();
  if (!title || title.length > ROUTINE_TITLE_MAX) return null;
  if (!Number.isInteger(r.days_before) || r.days_before < 0 || r.days_before > MAX_ROUTINE_DAYS)
    return null;
  return { id: r.id, title, days_before: r.days_before, daily: !!r.daily };
}

export const routineWhen = (r: Pick<Routine, "days_before" | "daily">) => {
  const day = r.days_before === 0 ? "当日" : `${r.days_before} 日前`;
  return r.daily ? (r.days_before === 0 ? "当日" : `${day}から毎日`) : day;
};

/** The contest meant by a name (and a date, when names repeat): exact first, then partial. */
export function findContest<T extends { name: string; date: string }>(
  list: T[],
  name: string,
  date?: string,
): T[] {
  const q = name.trim();
  const pool = date ? list.filter((c) => c.date === date) : list;
  const exact = pool.filter((c) => c.name.trim() === q);
  if (exact.length) return exact;
  return pool.filter((c) => c.name.includes(q) || q.includes(c.name.trim()));
}

type Ctx = {
  today: string;
  proposals: { kind: string }[];
  push: (p: NoteProposal | RoutineProposal | ContestChangeProposal) => void;
  newId: () => string;
  no: (content: string) => ToolResult;
  /** Refuses when no more cards fit in this reply. */
  full: () => ToolResult | null;
  dateProblem: (date: string) => string | null;
  /** The contest as it can be saved, or null. */
  checkContest: (c: ContestBase) => ContestBase | null;
  next: string;
  sources: MoreSources;
};

export type MoreSources = {
  dayNote: (date: string) => Promise<string | null>;
  exercises: () => Promise<{ id: string; name_ja: string; name_en: string | null }[]>;
  exerciseNote: (exerciseId: string) => Promise<string | null>;
  contestRoutines: () => Promise<Pick<Routine, "title" | "days_before" | "daily">[]>;
  contestList: () => Promise<Contest[]>;
};

const clean = (raw: unknown): Record<string, unknown> =>
  raw && typeof raw === "object"
    ? Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== null && v !== ""))
    : {};

export function moreProposals(ctx: Ctx) {
  const { no } = ctx;
  const shown = <K extends string>(kind: K) =>
    ctx.proposals.filter((p) => p.kind === kind) as unknown as Extract<
      NoteProposal | RoutineProposal | ContestChangeProposal,
      { kind: K }
    >[];
  const ok = (content: string): ToolResult => ({ content, isError: false, source: null });

  async function note(raw: unknown): Promise<ToolResult> {
    const parsed = NoteInput.safeParse(clean(raw));
    if (!parsed.success) return no("入力が正しくありません。メモの内容と、日付か種目名が必要です");
    const { target, text } = parsed.data;

    if (target === "day") {
      const date = parsed.data.date;
      if (!date) return no("どの日のメモか分かりません。日付を入れてください");
      const problem = ctx.dateProblem(date);
      if (problem) return no(problem);
      if (!noteText("day", text))
        return no(`その日のメモは ${NOTE_LIMITS.day} 文字までです。短くまとめ直してください`);
      if (shown("note").some((p) => p.target === "day" && p.date === date))
        return no(`その日のメモのカードはもう出しています。${ctx.next}`);
      const limit = ctx.full();
      if (limit) return limit;
      const current = (await ctx.sources.dayNote(date))?.trim() || null;
      const joined = joinDayNote(current, text);
      if (!joined)
        return no(
          current?.includes(text.trim())
            ? "同じ内容がその日のメモにもう入っています"
            : `その日にはすでにメモがあり、足すと ${NOTE_LIMITS.day} 文字を超えます。コンディションの画面で直すよう案内してください`,
        );
      ctx.push({ id: ctx.newId(), kind: "note", target, date, text: joined, current });
      return ok(
        `確認カードを回答の下に表示します。まだ保存されていません。${
          current ? "その日にはすでにメモがあるので、その後ろに足す形にしています。" : ""
        }${ctx.next}`,
      );
    }

    const name = parsed.data.exercise;
    if (!name) return no("どの種目のメモか分かりません。種目名を入れてください");
    const body = noteText("exercise", text);
    if (!body)
      return no(`種目のメモは ${NOTE_LIMITS.exercise} 文字までです。短くまとめ直してください`);
    const hits = matchExercises(await ctx.sources.exercises(), name);
    if (hits.length === 0)
      return no(
        `「${name}」に合う種目が登録されていません。別の呼び方がないか本人に聞いてください`,
      );
    if (hits.length > 1)
      return no(
        `「${name}」に合う種目が複数あります：${hits
          .slice(0, 6)
          .map((h) => h.name_ja)
          .join("、")}。どれか本人に確かめ、その名前で呼び直してください`,
      );
    const hit = hits[0]!;
    if (shown("note").some((p) => p.target === "exercise" && p.exercise_id === hit.id))
      return no(`「${hit.name_ja}」のメモのカードはもう出しています。${ctx.next}`);
    const limit = ctx.full();
    if (limit) return limit;
    const current = (await ctx.sources.exerciseNote(hit.id))?.trim() || null;
    if (current === body) return no("同じ内容がその種目のメモにもう入っています");
    ctx.push({
      id: ctx.newId(),
      kind: "note",
      target,
      exercise_id: hit.id,
      exercise_name: hit.name_ja,
      text: body,
      current,
    });
    return ok(
      `確認カードを回答の下に表示します。まだ保存されていません。${
        current
          ? "この種目にはすでにメモがあり、保存すると書き換わります。そのことを一言伝えてください。"
          : ""
      }${ctx.next}`,
    );
  }

  async function routine(raw: unknown): Promise<ToolResult> {
    const parsed = RoutineInput.safeParse(clean(raw));
    if (!parsed.success)
      return no(
        `入力が正しくありません。やること（${ROUTINE_TITLE_MAX} 文字まで）と、大会の何日前か（0〜${MAX_ROUTINE_DAYS}）が必要です`,
      );
    const r = routinePayload({ id: ctx.newId(), daily: false, ...parsed.data });
    if (!r) return no("入力が正しくありません");
    const same = (x: Pick<Routine, "title" | "days_before" | "daily">) =>
      x.title.trim() === r.title && x.days_before === r.days_before && x.daily === r.daily;
    if (shown("routine").some((p) => same(p.routine)))
      return no(`そのルーティンのカードはもう出しています。${ctx.next}`);
    const limit = ctx.full();
    if (limit) return limit;
    if ((await ctx.sources.contestRoutines()).some(same))
      return no("同じルーティンがすでに登録されています");
    ctx.push({ id: ctx.newId(), kind: "routine", routine: r });
    return ok(
      `確認カードを回答の下に表示します。まだ保存されていません。保存すると、すべての大会で「${routineWhen(r)}」のやることに並びます。${ctx.next}`,
    );
  }

  async function contestChange(raw: unknown): Promise<ToolResult> {
    const parsed = ContestChangeInput.safeParse(clean(raw));
    if (!parsed.success)
      return no("入力が正しくありません。体重は 20〜300 kg、日付は YYYY-MM-DD です");
    const { contest: name, contest_date, ...given } = parsed.data;
    const list = await ctx.sources.contestList();
    const hits = findContest(list, name, contest_date);
    if (hits.length === 0)
      return no(
        list.length === 0
          ? "大会がまだ登録されていません。新しく登録するなら propose_contest を使ってください"
          : `「${name}」に合う大会が見つかりません。登録されている大会：${list
              .slice(-6)
              .map((c) => `${c.name}（${c.date}）`)
              .join("、")}`,
      );
    if (hits.length > 1)
      return no(
        `「${name}」に合う大会が複数あります：${hits
          .slice(0, 6)
          .map((c) => `${c.name}（${c.date}）`)
          .join("、")}。どれか本人に確かめ、contest_date に今の日付を入れて呼び直してください`,
      );
    const before = hits[0]!;

    const base = ctx.checkContest({
      id: before.id,
      name: given.name ?? before.name,
      date: given.date ?? before.date,
      category: given.category ?? before.category,
      location: given.location ?? before.location,
      note: before.note,
    });
    if (!base) return no("大会名か日付が正しくありません。日付を本人に確かめてください");
    const str = (text: string | undefined, kg: number | null) =>
      text ?? (kg === null ? "" : String(kg));
    const details = contestDetails({
      goal: given.goal ?? before.goal ?? "",
      targetWeight: str(given.target_weight_kg?.toString(), before.target_weight_kg),
      result: given.result ?? before.result ?? "",
      stageWeight: str(given.stage_weight_kg?.toString(), before.stage_weight_kg),
      reflection: given.reflection ?? before.reflection ?? "",
    });
    if (!details) return no("入力が長すぎるか、体重が正しくありません");
    const after: Contest = { ...base, ...details };

    const changes: ContestChange = {};
    const was: ContestChange = {};
    for (const key of CONTEST_CHANGE_KEYS) {
      if (given[key] === undefined || after[key] === before[key]) continue;
      Object.assign(changes, { [key]: after[key] });
      Object.assign(was, { [key]: before[key] });
    }
    const keys = Object.keys(changes) as ContestChangeKey[];
    if (keys.length === 0) return no("今の内容と同じです。変えるところがありません");
    if (after.date > ctx.today && keys.some((k) => AFTER_KEYS.includes(k)))
      return no("結果・当日の体重・振り返りは、大会の日を過ぎてから入れられます");
    if (
      (changes.name !== undefined || changes.date !== undefined) &&
      list.some((c) => c.id !== before.id && c.date === after.date && c.name.trim() === after.name)
    )
      return no("同じ名前・同じ日の大会がすでに登録されています");
    if (shown("contest_change").some((p) => p.contest_id === before.id))
      return no(`その大会の変更のカードはもう出しています。${ctx.next}`);
    const limit = ctx.full();
    if (limit) return limit;

    ctx.push({
      id: ctx.newId(),
      kind: "contest_change",
      contest_id: before.id,
      name: before.name,
      date: before.date,
      before: was,
      changes,
    });
    return ok(
      `確認カードを回答の下に表示します。まだ保存されていません。変わる項目：${keys
        .map((k) => CONTEST_CHANGE_LABELS[k])
        .join("、")}。${
        changes.date !== undefined
          ? "日付を変えると、カウントダウンとやることの日にちもその日に合わせて変わります。そのことを一言伝えてください。"
          : ""
      }${ctx.next}`,
    );
  }

  return {
    propose_note: note,
    propose_contest_routine: routine,
    propose_contest_change: contestChange,
  } as Record<string, (raw: unknown) => Promise<ToolResult>>;
}
