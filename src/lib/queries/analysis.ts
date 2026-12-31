"use client";

import { useQuery } from "@tanstack/react-query";
import { getSupabase } from "@/lib/supabase/client";

export function useWeeklyVolume(weekStart: string) {
  return useQuery({
    queryKey: ["weekly-volume", weekStart],
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("v_weekly_volume")
        .select("muscle_group, sets")
        .eq("week_start", weekStart);
      if (error) throw error;
      return Object.fromEntries(
        (data ?? []).map((r) => [r.muscle_group ?? "", r.sets ?? 0]),
      ) as Record<string, number>;
    },
  });
}

export type WeeklyReportRow = {
  week_start: string;
  avg_weight: number | null;
  avg_sleep: number | null;
  total_sets: number;
  avg_kcal: number | null;
};

export function useWeeklyReports(fromWeek: string) {
  return useQuery({
    queryKey: ["weekly-report", fromWeek],
    queryFn: async (): Promise<WeeklyReportRow[]> => {
      const { data, error } = await getSupabase()
        .from("v_weekly_report")
        .select("week_start, avg_weight, avg_sleep, total_sets, avg_kcal")
        .gte("week_start", fromWeek)
        .order("week_start");
      if (error) throw error;
      return (data ?? []).map((r) => ({
        week_start: r.week_start ?? "",
        avg_weight: r.avg_weight,
        avg_sleep: r.avg_sleep,
        total_sets: r.total_sets ?? 0,
        avg_kcal: r.avg_kcal,
      }));
    },
  });
}

export type EatenMeal = {
  date: string;
  eaten_at: string | null;
  items: { grams: number; food: { kcal: number; carb_g: number } }[];
};

const PAGE = 1000;

/** Meals recorded as eaten in [from, to] (dates), with what the cross analysis needs. */
export function useEatenMeals(from: string, to: string) {
  return useQuery({
    queryKey: ["eaten-meals", from, to],
    queryFn: async (): Promise<EatenMeal[]> => {
      const out: EatenMeal[] = [];
      // The API returns at most 1,000 rows at a time.
      for (let page = 0; page < 10; page++) {
        const { data, error } = await getSupabase()
          .from("meal_logs")
          .select("date, eaten_at, meal_log_items(grams, foods(kcal, carb_g))")
          .gte("date", from)
          .lte("date", to)
          .not("eaten_at", "is", null)
          .order("id")
          .range(page * PAGE, page * PAGE + PAGE - 1);
        if (error) throw error;
        out.push(
          ...data.map((m) => ({
            date: m.date,
            eaten_at: m.eaten_at,
            items: m.meal_log_items.flatMap((i) =>
              i.foods ? [{ grams: i.grams, food: i.foods }] : [],
            ),
          })),
        );
        if (data.length < PAGE) break;
      }
      return out;
    },
  });
}
