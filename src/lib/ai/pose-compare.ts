import { z } from "zod";

/*
 * What can be seen to differ between two photos of the same pose. Words only: a photo can't
 * give body fat or muscle mass, so no figures, scores or verdicts reach the screen.
 */

export const POSE_AREAS = {
  shoulders: "肩",
  chest: "胸",
  back: "背中",
  arms: "腕",
  midsection: "腹まわり",
  legs: "脚",
  outline: "全体の輪郭",
} as const;
export type PoseArea = keyof typeof POSE_AREAS;

export const POSE_CHANGES = {
  clearer: "線がはっきり見える",
  softer: "線がやわらかく見える",
  fuller: "張りが大きく見える",
  flatter: "張りが控えめに見える",
  same: "大きな違いは見えない",
  cannot_tell: "この写真では分からない",
} as const;
export type PoseChange = keyof typeof POSE_CHANGES;

export const CONDITIONS = {
  lighting: "光の当たり方",
  framing: "撮る距離と角度",
  stance: "ポーズの取り方",
} as const;
export type Condition = keyof typeof CONDITIONS;

const keys = <T extends Record<string, string>>(o: T) =>
  Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const Match = z.enum(["similar", "different", "unclear"]);

export const PoseCompareSchema = z.object({
  comparable: z
    .boolean()
    .describe("false unless both photos show one clothed adult posing, in broadly the same pose"),
  conditions: z.object({ lighting: Match, framing: Match, stance: Match }),
  areas: z.array(
    z.object({
      area: z.enum(keys(POSE_AREAS)),
      change: z.enum(keys(POSE_CHANGES)),
      seen: z.string().describe("one short Japanese sentence: what in the photos shows it"),
    }),
  ),
  tips: z
    .array(z.object({ tip: z.string(), reason: z.string() }))
    .describe("at most 2, on posing or how to take the next photo"),
});
export type PoseReading = z.infer<typeof PoseCompareSchema>;

/** What is stored and shown. Parsed again when read back, since the column is free JSON. */
export const PoseResultSchema = z.object({
  differing: z.array(z.enum(keys(CONDITIONS))),
  unclear: z.array(z.enum(keys(CONDITIONS))),
  areas: z.array(
    z.object({
      area: z.enum(keys(POSE_AREAS)),
      change: z.enum(keys(POSE_CHANGES)),
      seen: z.string().nullable(),
    }),
  ),
  tips: z.array(z.object({ tip: z.string(), reason: z.string() })),
});
export type PoseResult = z.infer<typeof PoseResultSchema>;

/** Figures, body-fat talk, verdicts on the person, health and diet advice. */
const UNWANTED =
  /[0-9０-９]|[%％]|パーセント|体脂肪|筋肉量|体重|点満点|採点|痩|やせ|太っ|太り|肥満|だらしな|醜|美し|魅力|セクシー|病|診断|薬|ステロイド|食事|カロリー|減量|増量|水抜き|塩抜き|おめでとう|素晴らし|残念/;
const MAX_TEXT = 120;

/** The sentence if it may be shown, else null. */
export function plainSentence(text: string): string | null {
  const t = text.trim().replace(/\s+/g, " ");
  return t && t.length <= MAX_TEXT && !UNWANTED.test(t) ? t : null;
}

/** The reading reduced to what is shown, or null when the photos can't be compared. */
export function poseResult(reading: PoseReading): PoseResult | null {
  if (!reading.comparable) return null;
  const names = keys(CONDITIONS);
  const seen = new Set<PoseArea>();
  const areas = reading.areas.flatMap((a) => {
    if (seen.has(a.area)) return [];
    seen.add(a.area);
    return [{ area: a.area, change: a.change, seen: plainSentence(a.seen) }];
  });
  if (areas.length === 0) return null;
  const tips = reading.tips.flatMap((t) => {
    const tip = plainSentence(t.tip);
    const reason = plainSentence(t.reason);
    return tip && reason ? [{ tip, reason }] : [];
  });
  return {
    differing: names.filter((n) => reading.conditions[n] === "different"),
    unclear: names.filter((n) => reading.conditions[n] === "unclear"),
    areas,
    tips: tips.slice(0, 2),
  };
}

/** How far the comparison can be trusted, said before the comparison itself. */
export function conditionNote(r: Pick<PoseResult, "differing" | "unclear">): string {
  const list = (cs: Condition[]) => cs.map((c) => CONDITIONS[c]).join("、");
  if (r.differing.length)
    return `${list(r.differing)}が 2 枚で違います。見え方の差は、体の変化ではなく撮り方による可能性があります`;
  if (r.unclear.length) return `${list(r.unclear)}が同じかどうかは、写真から判断できませんでした`;
  return "撮り方はおおむねそろっています。それでも、写真の見え方は光や張りで日ごとに変わります";
}

type Shot = { id: string; pose: string; taken_on: string; created_at: string };

/**
 * The two photos in the order they were taken; on the same day, the order they were added. The
 * screen and the server both use this, so "before" means the same photo on each side.
 */
export function inOrder<T extends Shot>(a: T, b: T): [T, T] {
  const at = (s: Shot) => `${s.taken_on} ${s.created_at} ${s.id}`;
  return at(a) <= at(b) ? [a, b] : [b, a];
}

/**
 * Whether the profile says this person is under 18. Only the year is known, so the year they
 * turn 18 still counts as under. An unknown year is left to the consent, which asks.
 */
export function isMinor(birthYear: number | null, today: string): boolean {
  return birthYear !== null && Number(today.slice(0, 4)) - birthYear <= 18;
}
