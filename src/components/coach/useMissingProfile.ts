"use client";

import { useQuery } from "@tanstack/react-query";
import { getSupabase } from "@/lib/supabase/client";

/** Whether height or birth year is unset, which the coach's energy estimates need. */
export function useMissingProfile(): boolean {
  const { data } = useQuery({
    queryKey: ["coach-profile"],
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("profiles")
        .select("height_cm, birth_year")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  return data != null && (data.height_cm === null || data.birth_year === null);
}
