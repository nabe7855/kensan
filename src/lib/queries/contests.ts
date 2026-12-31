"use client";

import { useQuery } from "@tanstack/react-query";
import { NO_DETAILS, type Check, type Contest, type Routine } from "@/lib/contest";
import { isPhaseKind, type SeasonPhase } from "@/lib/season";
import { getSupabase } from "@/lib/supabase/client";

export const contestKeys = {
  all: ["contests"] as const,
  routines: ["contest-routines"] as const,
  checks: (contestId: string) => ["contest-checks", contestId] as const,
  phases: ["season-phases"] as const,
};

// Contests cached on the device before goals and results existed lack those fields entirely.
const withDetails = (rows: Contest[]): Contest[] => rows.map((c) => ({ ...NO_DETAILS, ...c }));

export function useContests() {
  return useQuery({
    queryKey: contestKeys.all,
    select: withDetails,
    queryFn: async (): Promise<Contest[]> => {
      const { data, error } = await getSupabase()
        .from("contests")
        .select(
          "id, name, date, category, location, note, goal, target_weight_kg, result, stage_weight_kg, reflection",
        )
        .order("date");
      if (error) throw error;
      return data;
    },
  });
}

export function useContestRoutines() {
  return useQuery({
    queryKey: contestKeys.routines,
    queryFn: async (): Promise<Routine[]> => {
      const { data, error } = await getSupabase()
        .from("contest_routines")
        .select("id, title, days_before, daily")
        .order("days_before", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

export function useContestChecks(contestId: string | null) {
  return useQuery({
    queryKey: contestKeys.checks(contestId ?? ""),
    enabled: !!contestId,
    queryFn: async (): Promise<Check[]> => {
      const { data, error } = await getSupabase()
        .from("contest_checks")
        .select("task_key, on_date")
        .eq("contest_id", contestId!);
      if (error) throw error;
      return data;
    },
  });
}

/** The phases planned around the contests, oldest first. */
export function useSeasonPhases() {
  return useQuery({
    queryKey: contestKeys.phases,
    queryFn: async (): Promise<SeasonPhase[]> => {
      const { data, error } = await getSupabase()
        .from("season_phases")
        .select("id, kind, start_date, end_date, note")
        .order("start_date");
      if (error) throw error;
      return data.flatMap((p) => (isPhaseKind(p.kind) ? [{ ...p, kind: p.kind }] : []));
    },
  });
}
