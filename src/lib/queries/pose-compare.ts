"use client";

import { useQuery } from "@tanstack/react-query";
import { PoseResultSchema, type PoseResult } from "@/lib/ai/pose-compare";
import { getSupabase } from "@/lib/supabase/client";

export const poseCompareKeys = {
  consent: ["pose-ai-consent"] as const,
  pair: (before: string, after: string) => ["pose-comparison", before, after] as const,
};

/** Whether the person agreed to send posing photos to the AI. */
export function usePoseConsent(userId: string) {
  return useQuery({
    queryKey: poseCompareKeys.consent,
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await getSupabase()
        .from("profiles")
        .select("pose_ai_consented_at")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return Boolean(data?.pose_ai_consented_at);
    },
  });
}

/** Saved straight away, not queued: the server checks it before any photo is sent. */
export async function savePoseConsent(userId: string, agreed: boolean) {
  const { error } = await getSupabase()
    .from("profiles")
    .update(
      agreed
        ? { pose_ai_consented_at: new Date().toISOString(), ai_enabled: true }
        : { pose_ai_consented_at: null },
    )
    .eq("user_id", userId);
  if (error) throw error;
}

/** The saved comparison of a pair, or null when it hasn't been made. */
export function usePoseComparison(before: string, after: string) {
  return useQuery({
    queryKey: poseCompareKeys.pair(before, after),
    queryFn: async (): Promise<PoseResult | null> => {
      const { data, error } = await getSupabase()
        .from("pose_comparisons")
        .select("result")
        .eq("before_id", before)
        .eq("after_id", after)
        .maybeSingle();
      if (error) throw error;
      return PoseResultSchema.safeParse(data?.result).data ?? null;
    },
  });
}
