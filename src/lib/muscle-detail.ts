import { BODY_PARTS, jstDate, type BodyPart, type Session } from "./sessions";

/*
 * Muscles in finer detail than the 12 groups: where a set lands as a prime mover and where
 * as an assist, counted apart. Exercises without a detailed assignment are reported as such
 * rather than guessed into one.
 */

export const DETAIL_MUSCLES = [
  { key: "chest_upper", label: "胸・上部", part: "chest", group: "chest" },
  { key: "chest_mid", label: "胸・中部", part: "chest", group: "chest" },
  { key: "chest_lower", label: "胸・下部", part: "chest", group: "chest" },
  { key: "lats", label: "広背筋", part: "back", group: "back" },
  { key: "traps", label: "僧帽筋", part: "back", group: "traps" },
  { key: "erectors", label: "脊柱起立筋", part: "back", group: "back" },
  { key: "delt_front", label: "肩・前部", part: "shoulders", group: "shoulders" },
  { key: "delt_mid", label: "肩・中部", part: "shoulders", group: "shoulders" },
  { key: "delt_rear", label: "肩・後部", part: "shoulders", group: "shoulders" },
  { key: "biceps", label: "上腕二頭筋", part: "arms", group: "biceps" },
  { key: "triceps", label: "上腕三頭筋", part: "arms", group: "triceps" },
  { key: "forearms", label: "前腕", part: "arms", group: "forearms" },
  { key: "quads", label: "大腿四頭筋", part: "legs", group: "quads" },
  { key: "hamstrings", label: "ハムストリングス", part: "legs", group: "hamstrings" },
  { key: "glutes", label: "臀部", part: "legs", group: "glutes" },
  { key: "calves", label: "ふくらはぎ", part: "legs", group: "calves" },
  { key: "abs", label: "腹", part: "abs", group: "abs" },
] as const satisfies readonly { key: string; label: string; part: BodyPart; group: string }[];

export type DetailMuscle = (typeof DETAIL_MUSCLES)[number]["key"];

const BY_KEY = new Map<string, (typeof DETAIL_MUSCLES)[number]>(
  DETAIL_MUSCLES.map((m) => [m.key, m]),
);
export const isDetailMuscle = (k: string): k is DetailMuscle => BY_KEY.has(k);
export const detailLabel = (k: string) => BY_KEY.get(k)?.label ?? k;

/** A group that is one detailed muscle maps straight across; chest, back and shoulders do not. */
const EXACT = new Map<string, DetailMuscle>(
  DETAIL_MUSCLES.filter((m) => DETAIL_MUSCLES.filter((x) => x.group === m.group).length === 1).map(
    (m) => [m.group, m.key],
  ),
);

export type MuscleTags = {
  muscle_groups: string[];
  prime_muscles?: string[] | null;
  assist_muscles?: string[] | null;
};

export type Assignment = {
  prime: DetailMuscle[];
  assist: DetailMuscle[];
  /** The body part of a prime mover whose detail is not set, e.g. a custom chest exercise. */
  unset: BodyPart | null;
};

const partOfGroup = (group: string | undefined): BodyPart | null =>
  BODY_PARTS.find((p) => (p.groups as readonly string[]).includes(group ?? ""))?.key ?? null;

/**
 * Where an exercise's sets count. The detailed assignment wins; without one, groups that are
 * a single muscle carry over and the rest stay unset.
 */
export function assignmentOf(ex: MuscleTags | null | undefined): Assignment {
  const prime = (ex?.prime_muscles ?? []).filter(isDetailMuscle);
  if (prime.length > 0) {
    const assist = (ex?.assist_muscles ?? []).filter(isDetailMuscle);
    return { prime, assist: assist.filter((m) => !prime.includes(m)), unset: null };
  }
  const [first, ...rest] = ex?.muscle_groups ?? [];
  const exact = EXACT.get(first ?? "");
  return {
    prime: exact ? [exact] : [],
    assist: rest.flatMap((g) => EXACT.get(g) ?? []),
    unset: exact ? null : partOfGroup(first),
  };
}

/** The 12-group list an assignment implies (prime first), for features that still use groups. */
export function groupsOf(prime: DetailMuscle[], assist: DetailMuscle[]): string[] {
  return [...new Set([...prime, ...assist].map((m) => BY_KEY.get(m)!.group))];
}

export type MuscleWeek = {
  muscle: DetailMuscle;
  label: string;
  part: BodyPart;
  /** Hard sets where this muscle is the prime mover. */
  prime: number;
  /** Hard sets where it assists. */
  assist: number;
  /** Days it was trained as a prime mover. */
  days: number;
};

export type DetailSets = {
  muscles: MuscleWeek[];
  /** Hard sets whose prime mover has no detail, by exercise. */
  unset: { exerciseId: string; name: string; part: BodyPart | null; sets: number }[];
};

const hard = (s: Session["sets"][number]) => s.set_type !== "warmup" && (s.reps ?? 0) > 0;

/** Hard sets per detailed muscle, prime and assist apart. */
export function detailSets(sessions: Session[]): DetailSets {
  const prime = new Map<DetailMuscle, number>();
  const assist = new Map<DetailMuscle, number>();
  const days = new Map<DetailMuscle, Set<string>>();
  const unset = new Map<string, DetailSets["unset"][number]>();
  for (const session of sessions) {
    const day = jstDate(session.started_at);
    for (const s of session.sets) {
      if (!hard(s)) continue;
      const a = assignmentOf(s.exercise);
      for (const m of a.prime) {
        prime.set(m, (prime.get(m) ?? 0) + 1);
        days.set(m, (days.get(m) ?? new Set()).add(day));
      }
      for (const m of a.assist) assist.set(m, (assist.get(m) ?? 0) + 1);
      if (a.prime.length === 0) {
        const row = unset.get(s.exercise_id) ?? {
          exerciseId: s.exercise_id,
          name: s.exercise?.name_ja ?? "",
          part: a.unset,
          sets: 0,
        };
        unset.set(s.exercise_id, { ...row, sets: row.sets + 1 });
      }
    }
  }
  return {
    muscles: DETAIL_MUSCLES.map((m) => ({
      muscle: m.key,
      label: m.label,
      part: m.part,
      prime: prime.get(m.key) ?? 0,
      assist: assist.get(m.key) ?? 0,
      days: days.get(m.key)?.size ?? 0,
    })),
    unset: [...unset.values()].sort((a, b) => b.sets - a.sets),
  };
}

export type SetTarget = { key: string; min_sets: number; max_sets: number };

export const MAX_TARGET_SETS = 40;
/** Key of a whole body part's range, next to the detailed muscles' own keys. */
export const partTargetKey = (part: BodyPart) => `part:${part}`;

/** The person's own weekly range for a key, or null when they have not set one. */
export function targetRange(targets: SetTarget[], key: string): [number, number] | null {
  const t = targets.find((x) => x.key === key);
  return t ? [t.min_sets, t.max_sets] : null;
}

/** A range the form may save: whole sets, 0 ≤ min ≤ max ≤ 40, and max above 0. */
export function validRange(min: number, max: number): boolean {
  return (
    Number.isInteger(min) &&
    Number.isInteger(max) &&
    min >= 0 &&
    max >= min &&
    max > 0 &&
    max <= MAX_TARGET_SETS
  );
}
