"use client";

import { useQuery } from "@tanstack/react-query";
import type { ReportKind, ReportResult } from "@/lib/ai/report";
import type { PeakResult } from "@/lib/ai/peak";
import { getSupabase } from "@/lib/supabase/client";

export type AiReport = {
  id: string;
  kind: ReportKind;
  period_start: string;
  period_end: string;
  /** Written before the period was over. */
  is_partial: boolean;
  facts: unknown;
  result: ReportResult;
  kcal_delta: number;
  applied_at: string | null;
  created_at: string;
};

export const aiKeys = { reports: ["ai-reports"] as const };

/** Every saved version of the latest reports, newest first. */
export function useAiReports() {
  return useQuery({
    queryKey: aiKeys.reports,
    queryFn: async (): Promise<AiReport[]> => {
      const { data, error } = await getSupabase()
        .from("ai_reports")
        .select(
          "id, kind, period_start, period_end, is_partial, facts, result, kcal_delta, applied_at, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(80);
      if (error) throw error;
      return data as unknown as AiReport[];
    },
  });
}

export type AiMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
};

export const messagesKey = ["ai-messages"] as const;

/** The latest coach conversation, oldest first. */
export function useAiMessages() {
  return useQuery({
    queryKey: messagesKey,
    queryFn: async (): Promise<AiMessage[]> => {
      const { data, error } = await getSupabase()
        .from("ai_messages")
        .select("id, role, content, created_at")
        .order("created_at", { ascending: false })
        .limit(60);
      if (error) throw error;
      return (data as AiMessage[]).reverse();
    },
  });
}

export type AiPeakPlan = { id: string; on_date: string; result: PeakResult; created_at: string };

export const peakKey = (contestId: string) => ["ai-peak", contestId] as const;

/** The latest final-week plan for a contest. */
export function useAiPeakPlan(contestId: string, enabled: boolean) {
  return useQuery({
    queryKey: peakKey(contestId),
    enabled,
    queryFn: async (): Promise<AiPeakPlan | null> => {
      const { data, error } = await getSupabase()
        .from("ai_peak_plans")
        .select("id, on_date, result, created_at")
        .eq("contest_id", contestId)
        .order("on_date", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as AiPeakPlan | null;
    },
  });
}
