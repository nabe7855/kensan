import type { createClient } from "@/lib/supabase/server";
import type { SetTarget } from "@/lib/muscle-detail";
import type { DayType, Target } from "@/lib/nutrition";
import { addDaysISO } from "@/lib/prep";
import { jstDate, type Session, type SessionSet } from "@/lib/sessions";
import { MAX_MEMORIES, type Memory } from "./memory";
import type { ConditionRow, HistoryRow, MealRow } from "./records";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const PAGE = 1000;
const MAX_ROWS = 20_000;

/** Reads every page; PostgREST stops at 1,000 rows without saying so. */
export async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
  throw new Error("too many rows");
}

const start = (date: string) => `${date}T00:00:00+09:00`;
const after = (date: string) => start(addDaysISO(date, 1));

/**
 * Read-only access to one person's records. Runs with their own session, so row level security
 * applies, and each query also names the user so a policy mistake can't widen it.
 */
export function recordsFor(supabase: Supabase, userId: string) {
  const one = async <T>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> => {
    const { data, error } = await p;
    if (error) throw error;
    return data as T;
  };

  return {
    exercises: () =>
      allRows<ExerciseRow>((a, b) =>
        supabase
          .from("exercises")
          .select("id, name_ja, name_en, muscle_groups, prime_muscles, assist_muscles, equipment")
          .or(`user_id.is.null,user_id.eq.${userId}`)
          .order("id")
          .range(a, b),
      ),

    sessions: async (from: string, to: string): Promise<Session[]> => {
      const rows = await allRows<
        Omit<Session, "sets"> & {
          workout_sets: (Omit<SessionSet, "exercise"> & { exercises: SessionSet["exercise"] })[];
        }
      >((a, b) =>
        supabase
          .from("workouts")
          .select(
            "id, started_at, ended_at, pump, soreness, joint, load_feel, pain_areas, gym_id, workout_sets(id, exercise_id, set_no, set_type, weight_kg, reps, rir, is_pr, done_at, bodyweight_kg, load_mode, exercises(name_ja, muscle_groups, prime_muscles, assist_muscles, equipment))",
          )
          .eq("user_id", userId)
          .gte("started_at", start(from))
          .lt("started_at", after(to))
          .order("started_at", { ascending: false })
          .order("id")
          .range(a, b),
      );
      return rows.map(({ workout_sets, ...w }) => ({
        ...w,
        sets: workout_sets.map(({ exercises, ...s }) => ({ ...s, exercise: exercises })),
      }));
    },

    /** Every set of these exercises up to a date, however long ago. */
    setHistory: async (exerciseIds: string[], to: string): Promise<HistoryRow[]> => {
      if (!exerciseIds.length) return [];
      const rows = await allRows<
        Omit<HistoryRow, "date"> & { workouts: { started_at: string } | null }
      >((a, b) =>
        supabase
          .from("workout_sets")
          .select("exercise_id, set_type, weight_kg, reps, workouts!inner(started_at)")
          .eq("user_id", userId)
          .in("exercise_id", exerciseIds)
          .lt("workouts.started_at", after(to))
          .order("id")
          .range(a, b),
      );
      return rows.flatMap(({ workouts, ...r }) =>
        workouts ? [{ ...r, date: jstDate(workouts.started_at) }] : [],
      );
    },

    /** Dates with a workout, for telling training days from days off. */
    trainedDates: async (from: string, to: string): Promise<Set<string>> => {
      const rows = await allRows<{ started_at: string }>((a, b) =>
        supabase
          .from("workouts")
          .select("started_at")
          .eq("user_id", userId)
          .gte("started_at", start(from))
          .lt("started_at", after(to))
          .order("id")
          .range(a, b),
      );
      return new Set(rows.map((r) => jstDate(r.started_at)));
    },

    meals: async (from: string, to: string): Promise<MealRow[]> => {
      const rows = await allRows<
        Omit<MealRow, "items"> & {
          meal_log_items: { grams: number; foods: MealRow["items"][number]["food"] | null }[];
        }
      >((a, b) =>
        supabase
          .from("meal_logs")
          .select(
            "date, eaten_at, slot, title, meal_log_items(grams, foods(name, kcal, protein_g, fat_g, carb_g, sodium_mg))",
          )
          .eq("user_id", userId)
          .gte("date", from)
          .lte("date", to)
          .order("id")
          .range(a, b),
      );
      return rows.map(({ meal_log_items, ...m }) => ({
        ...m,
        items: meal_log_items.flatMap((i) => (i.foods ? [{ grams: i.grams, food: i.foods }] : [])),
      }));
    },

    overrides: async (from: string, to: string): Promise<Map<string, DayType>> => {
      const rows = await allRows<{ date: string; day_type: DayType }>((a, b) =>
        supabase
          .from("day_overrides")
          .select("date, day_type")
          .eq("user_id", userId)
          .gte("date", from)
          .lte("date", to)
          .order("date")
          .range(a, b),
      );
      return new Map(rows.map((r) => [r.date, r.day_type]));
    },

    checkins: (from: string, to: string) =>
      allRows<ConditionRow>((a, b) =>
        supabase
          .from("daily_checkins")
          .select(
            "date, weight_kg, weighed_at, hunger, sleep, mood, energy, libido, bowel, salt_level, rhr, temp_c, pain_areas, note",
          )
          .eq("user_id", userId)
          .gte("date", from)
          .lte("date", to)
          .order("date")
          .range(a, b),
      ),

    targets: () =>
      allRows<Target>((a, b) =>
        supabase
          .from("nutrition_targets")
          .select("effective_from, day_type, kcal, protein_g, fat_g, carb_g")
          .eq("user_id", userId)
          .order("effective_from")
          .order("day_type")
          .range(a, b),
      ),

    profile: () =>
      one<ProfileRow | null>(
        supabase
          .from("profiles")
          .select("height_cm, sex, birth_year, training_phase, track_libido, show_rir, meal_slots")
          .eq("user_id", userId)
          .maybeSingle(),
      ),

    prep: () =>
      one<PrepRow | null>(
        supabase
          .from("preps")
          .select(
            "contest_name, contest_date, start_date, start_weight_kg, target_weight_kg, weekly_rate_pct, why_text",
          )
          .eq("user_id", userId)
          .eq("is_active", true)
          .maybeSingle(),
      ),

    contests: () =>
      one<ContestRow[]>(
        supabase
          .from("contests")
          .select(
            "id, name, date, category, location, note, goal, target_weight_kg, result, stage_weight_kg, reflection",
          )
          .eq("user_id", userId)
          .order("date"),
      ),

    /** What the person's phone measured (Apple Health), by day. */
    healthDays: (from: string, to: string) =>
      one<HealthDayRow[]>(
        supabase
          .from("health_days")
          .select("date, steps, sleep_min, active_kcal")
          .eq("user_id", userId)
          .gte("date", from)
          .lte("date", to)
          .order("date"),
      ),

    /** The person's pre-contest routine items, shared by every contest. */
    contestRoutines: () =>
      one<{ title: string; days_before: number; daily: boolean }[]>(
        supabase
          .from("contest_routines")
          .select("title, days_before, daily")
          .eq("user_id", userId)
          .order("days_before", { ascending: false }),
      ),

    seasonPhases: () =>
      one<SeasonPhaseRow[]>(
        supabase
          .from("season_phases")
          .select("kind, start_date, end_date, note")
          .eq("user_id", userId)
          .order("start_date"),
      ),

    routines: () =>
      one<RoutineRow[]>(
        supabase
          .from("routines")
          .select(
            "name, weekdays, routine_exercises(order_idx, target_sets, target_reps, target_rir, rest_sec, exercises(name_ja))",
          )
          .eq("user_id", userId)
          .order("order_idx"),
      ),

    mealSets: () =>
      one<{ name: string; group_name: string | null; meal_template_items: MealSetItem[] }[]>(
        supabase
          .from("meal_templates")
          .select(
            "name, group_name, meal_template_items(grams, foods(name, kcal, protein_g, fat_g, carb_g, sodium_mg))",
          )
          .eq("user_id", userId)
          .order("order_idx"),
      ),

    fridge: () =>
      one<{ foods: MealRow["items"][number]["food"] | null }[]>(
        supabase
          .from("fridge_items")
          .select("foods(name, kcal, protein_g, fat_g, carb_g, sodium_mg)")
          .eq("user_id", userId),
      ),

    exerciseNotes: async (ids: string[]): Promise<Map<string, string>> => {
      if (!ids.length) return new Map();
      const rows = await one<{ exercise_id: string; note: string }[]>(
        supabase
          .from("exercise_notes")
          .select("exercise_id, note")
          .eq("user_id", userId)
          .in("exercise_id", ids),
      );
      return new Map(rows.map((r) => [r.exercise_id, r.note]));
    },

    pastMessages: (keyword: string) =>
      one<{ role: string; content: string; created_at: string }[]>(
        supabase
          .from("ai_messages")
          .select("role, content, created_at")
          .eq("user_id", userId)
          .ilike("content", `%${keyword.replace(/[\\%_]/g, "\\$&")}%`)
          .order("created_at", { ascending: false })
          .limit(8),
      ),

    /** What the person chose to have remembered, oldest first. */
    memories: () =>
      one<Memory[]>(
        supabase
          .from("ai_memories")
          .select("id, category, content, source, created_at, updated_at")
          .eq("user_id", userId)
          .order("created_at")
          .order("id")
          .limit(MAX_MEMORIES),
      ),

    /** The person's gyms, for naming where a workout was done. */
    gyms: () =>
      one<{ id: string; name: string }[]>(
        supabase
          .from("gyms")
          .select("id, name")
          .eq("user_id", userId)
          .order("created_at")
          .limit(50),
      ),

    /** Weekly set ranges the person set for themselves. */
    setTargets: () =>
      one<SetTarget[]>(
        supabase
          .from("muscle_set_targets")
          .select("key, min_sets, max_sets")
          .eq("user_id", userId)
          .order("key")
          .limit(60),
      ),

    memorySuggest: async (): Promise<boolean> => {
      const row = await one<{ ai_memory_suggest: boolean } | null>(
        supabase.from("profiles").select("ai_memory_suggest").eq("user_id", userId).maybeSingle(),
      );
      return row?.ai_memory_suggest ?? true;
    },

    /** Foods by name or everyday alias: the person's own and the shared ones. */
    foodSearch: (query: string) =>
      one<FoodHit[]>(
        supabase
          .from("foods")
          .select("id, name, kcal, protein_g, fat_g, carb_g, unit_name, unit_grams, user_id")
          .or(`user_id.is.null,user_id.eq.${userId}`)
          .or(
            ["name", "aliases"]
              .map((c) => `${c}.ilike.%${query.replace(/[%_,().\\*"]/g, " ").trim()}%`)
              .join(","),
          )
          .order("name")
          .limit(60),
      ),

    /** Of these ids, the foods the person can use. */
    foodsByIds: (ids: string[]) =>
      one<FoodHit[]>(
        supabase
          .from("foods")
          .select("id, name, kcal, protein_g, fat_g, carb_g, unit_name, unit_grams, user_id")
          .or(`user_id.is.null,user_id.eq.${userId}`)
          .in("id", ids),
      ),

    /** Saved reports, newest first. A period can appear more than once: one row per version. */
    reviews: () =>
      one<ReviewRow[]>(
        supabase
          .from("ai_reports")
          .select("kind, period_start, period_end, is_partial, result")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(12),
      ),
  };
}

export type FoodHit = {
  id: string;
  name: string;
  kcal: number;
  protein_g: number;
  fat_g: number;
  carb_g: number;
  unit_name: string | null;
  unit_grams: number | null;
  user_id: string | null;
};

export type ReviewRow = {
  kind: string;
  period_start: string;
  period_end: string;
  is_partial: boolean;
  result: unknown;
};

export type ExerciseRow = {
  id: string;
  name_ja: string;
  name_en: string | null;
  muscle_groups: string[];
  prime_muscles?: string[];
  assist_muscles?: string[];
  equipment: string | null;
};
export type ProfileRow = {
  height_cm: number | null;
  sex: string | null;
  birth_year: number | null;
  training_phase: string;
  track_libido: boolean;
  show_rir: boolean;
  meal_slots: string[];
};
export type PrepRow = {
  contest_name: string;
  contest_date: string;
  start_date: string;
  start_weight_kg: number;
  target_weight_kg: number;
  weekly_rate_pct: number;
  why_text: string | null;
};
export type HealthDayRow = {
  date: string;
  steps: number | null;
  sleep_min: number | null;
  active_kcal: number | null;
};

export type ContestRow = {
  id: string;
  name: string;
  date: string;
  category: string | null;
  location: string | null;
  note: string | null;
  goal: string | null;
  target_weight_kg: number | null;
  result: string | null;
  stage_weight_kg: number | null;
  reflection: string | null;
};
export type SeasonPhaseRow = {
  kind: string;
  start_date: string;
  end_date: string;
  note: string | null;
};
export type RoutineRow = {
  name: string;
  weekdays: number[];
  routine_exercises: {
    order_idx: number;
    target_sets: number | null;
    target_reps: number | null;
    target_rir: number | null;
    rest_sec: number | null;
    exercises: { name_ja: string } | null;
  }[];
};
type MealSetItem = { grams: number; foods: MealRow["items"][number]["food"] | null };

export type Records = ReturnType<typeof recordsFor>;
