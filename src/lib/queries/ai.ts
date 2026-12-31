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

export const aiKeys = {
  reports: ["ai-reports"] as const,
  versions: (kind: string, from: string, to: string) => ["ai-reports", kind, from, to] as const,
};

const REPORT_COLUMNS =
  "id, kind, period_start, period_end, is_partial, facts, result, kcal_delta, applied_at, created_at";

/** Every saved version of one period, newest first, however many reports there are in all. */
export function useAiReportVersions(period: { kind: ReportKind; from: string; to: string }) {
  return useQuery({
    queryKey: aiKeys.versions(period.kind, period.from, period.to),
    queryFn: async (): Promise<AiReport[]> => {
      const { data, error } = await getSupabase()
        .from("ai_reports")
        .select(REPORT_COLUMNS)
        .eq("kind", period.kind)
        .eq("period_start", period.from)
        .eq("period_end", period.to)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data as unknown as AiReport[];
    },
  });
}

/** The most recently written reports, newest first: the list to go back from. */
export function useAiReports() {
  return useQuery({
    queryKey: aiKeys.reports,
    queryFn: async (): Promise<AiReport[]> => {
      const { data, error } = await getSupabase()
        .from("ai_reports")
        .select(REPORT_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(200);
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
