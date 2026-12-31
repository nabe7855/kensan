import { z } from "zod";
import { ageFrom, bmrMifflin } from "@/lib/energy";

export type ChatRole = "user" | "assistant";
export type ChatRow = { role: ChatRole; content: string };

export const MAX_MESSAGE_CHARS = 1000;

/** How many earlier messages the coach sees. Older ones stay in the log but cost nothing. */
export const HISTORY_TURNS = 12;

const SOURCE_PREFIX = "参照した記録：";

/** The stored reply: the answer, then a last line the app adds naming what was looked up. */
export function withSources(text: string, sources: string[]): string {
  const clean = splitSources(text).text;
  return sources.length ? `${clean}\n\n${SOURCE_PREFIX}${sources.join("、")}` : clean;
}

export function splitSources(content: string): { text: string; sources: string | null } {
  const i = content.lastIndexOf(`\n${SOURCE_PREFIX}`);
  if (i < 0) return { text: content, sources: null };
  return {
    text: content.slice(0, i).trimEnd(),
    sources: content.slice(i + 1 + SOURCE_PREFIX.length).trim(),
  };
}

const SCREEN =
  /^\/(report\/\d{4}-\d{2}-\d{2}|analysis\/exercise\/[0-9a-f-]{36}|analysis\/cross|analysis|weight|nutrition|training|condition|contest|plan|settings|checkin|coach\/memory)$/;

/** Splits a reply into text and links. Only links to this app's own screens stay links. */
export function linkParts(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = [];
  let at = 0;
  for (const m of text.matchAll(/\[([^\]\n]+)\]\(([^)\s]+)\)/g)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push(SCREEN.test(m[2]!) ? { text: m[1]!, href: m[2]! } : { text: m[1]! });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/**
 * Earlier messages as API turns: starting with the user and alternating. A question whose
 * answer failed is folded into the next question instead of breaking the order.
 */
export function toTurns(rows: ChatRow[]): ChatRow[] {
  const turns: ChatRow[] = [];
  for (const row of rows) {
    // The app's own line must not teach the AI to write one itself.
    const r = row.role === "assistant" ? { ...row, content: splitSources(row.content).text } : row;
    const last = turns.at(-1);
    if (!last) {
      if (r.role === "user") turns.push({ ...r });
    } else if (last.role === r.role) {
      last.content = `${last.content}\n\n${r.content}`;
    } else {
      turns.push({ ...r });
    }
  }
  // The new question is appended by the caller, so history must end with an answer.
  if (turns.at(-1)?.role === "user") turns.pop();
  return turns;
}

/** First questions to offer on an empty conversation. */
export const STARTERS = [
  "前回の背中トレの内容を教えて",
  "今週と先週の部位別セット数を比べて",
  "昨日の食事で気をつけることは？",
  "最近の睡眠とトレーニングの関係は？",
];

/**
 * Who the coach is talking to, with energy figures the app works out so the AI never has to
 * calculate them (it got BMR wrong when left to do so).
 */
export const CoachProfileSchema = z.object({
  height_cm: z.number().min(100).max(250).nullable(),
  sex: z.enum(["male", "female", "other"]).nullable(),
  age: z.number().int().min(10).max(100).nullable(),
  /** Mifflin-St Jeor from the 7-day average weight. */
  bmr_kcal: z.number().int().min(500).max(5000).nullable(),
  /** Maintenance estimated from logged intake and the weight trend of the last 3 weeks. */
  maintenance_kcal: z.number().int().min(800).max(8000).nullable(),
});
export type CoachProfile = z.infer<typeof CoachProfileSchema>;

export function buildCoachProfile(input: {
  heightCm: number | null;
  sex: string | null;
  birthYear: number | null;
  today: string;
  weightAvgKg: number | null;
  maintenanceKcal: number | null;
}): CoachProfile {
  const age = ageFrom(input.birthYear, input.today);
  const sex =
    input.sex === "male" || input.sex === "female" || input.sex === "other" ? input.sex : null;
  return {
    height_cm: input.heightCm,
    sex,
    age,
    bmr_kcal: bmrMifflin({ weightKg: input.weightAvgKg, heightCm: input.heightCm, age, sex }),
    maintenance_kcal: input.maintenanceKcal,
  };
}
