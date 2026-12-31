/** How the weight of a set was written. Null means it was never said (older records). */
export const LOAD_MODES = [
  {
    key: "total",
    label: "両手の合計",
    short: "合計",
    note: "バーベルやマシンの重さ、ダンベル 2 個の合計",
  },
  { key: "per_hand", label: "片手ずつ", short: "片手", note: "ダンベル 1 個、または片側の重さ" },
] as const;

export type LoadMode = (typeof LOAD_MODES)[number]["key"];

export const isLoadMode = (v: unknown): v is LoadMode => LOAD_MODES.some((m) => m.key === v);

export const loadModeLabel = (m: LoadMode | null | undefined) =>
  LOAD_MODES.find((x) => x.key === m)?.label ?? "未設定";

/** Machines and cables differ from gym to gym; free weights and body weight do not. */
export const gymSpecific = (equipment: string | null | undefined) =>
  equipment === "machine" || equipment === "cable";

/** What has to match before two records of one exercise are compared. */
export type LoadContext = { gymId: string | null; mode: LoadMode | null };

type Tagged = { gym_id?: string | null; load_mode?: string | null };

export function contextOf(set: Tagged, equipment: string | null | undefined): LoadContext {
  return {
    gymId: gymSpecific(equipment) ? (set.gym_id ?? null) : null,
    mode: isLoadMode(set.load_mode) ? set.load_mode : null,
  };
}

export const contextKey = (c: LoadContext) => `${c.gymId ?? ""}|${c.mode ?? ""}`;

export const sameContext = (a: LoadContext, b: LoadContext) => contextKey(a) === contextKey(b);

/** Sets recorded the same way (and, for machines, at the same gym) as `context`. */
export function comparable<T extends Tagged>(
  sets: T[],
  context: LoadContext,
  equipment: string | null | undefined,
): T[] {
  const key = contextKey({
    gymId: gymSpecific(equipment) ? context.gymId : null,
    mode: context.mode,
  });
  return sets.filter((s) => contextKey(contextOf(s, equipment)) === key);
}

export type ContextGroup = LoadContext & { key: string; sets: number; lastAt: string };

/** The distinct ways an exercise was recorded, most recently used first. */
export function contextGroups<T extends Tagged & { done_at: string | null }>(
  sets: T[],
  equipment: string | null | undefined,
): ContextGroup[] {
  const groups = new Map<string, ContextGroup>();
  for (const s of sets) {
    const c = contextOf(s, equipment);
    const key = contextKey(c);
    const g = groups.get(key) ?? { ...c, key, sets: 0, lastAt: "" };
    g.sets += 1;
    if ((s.done_at ?? "") > g.lastAt) g.lastAt = s.done_at ?? "";
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** "〇〇ジム・片手ずつ"; parts that were never set are left out, "" when there is nothing. */
export function contextLabel(c: LoadContext, gymName: (id: string) => string | undefined): string {
  return [c.gymId ? (gymName(c.gymId) ?? "削除したジム") : null, c.mode && loadModeLabel(c.mode)]
    .filter(Boolean)
    .join("・");
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** A bodyweight set done with help (band, machine): the load is body weight minus the help. */
export function assistKg(weightKg: number | null, bodyweightKg: number | null): number | null {
  if (weightKg == null || bodyweightKg == null || weightKg >= bodyweightKg) return null;
  return r2(bodyweightKg - weightKg);
}

/** The way most recently used for an exercise, so a new workout starts the same way. */
export function lastMode(sets: (Tagged & { done_at: string | null })[]): LoadMode | null {
  const latest = [...sets].sort((a, b) => (b.done_at ?? "").localeCompare(a.done_at ?? ""))[0];
  return latest && isLoadMode(latest.load_mode) ? latest.load_mode : null;
}
