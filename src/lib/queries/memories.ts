"use client";

import { useQuery } from "@tanstack/react-query";
import type { Memory, MemoryCandidate } from "@/lib/ai/memory";
import { getSupabase } from "@/lib/supabase/client";

export const memoryKeys = {
  all: ["ai-memories"] as const,
  suggest: ["ai-memory-suggest"] as const,
  candidates: ["ai-memory-candidates"] as const,
};

/** Everything the coach remembers, oldest first. */
export function useMemories() {
  return useQuery({
    queryKey: memoryKeys.all,
    queryFn: async (): Promise<Memory[]> => {
      const { data, error } = await getSupabase()
        .from("ai_memories")
        .select("id, category, content, source, created_at, updated_at")
        .order("created_at")
        .order("id");
      if (error) throw error;
      return data as Memory[];
    },
  });
}

/** Whether the coach may suggest memories without being asked. */
export function useMemorySuggest() {
  return useQuery({
    queryKey: memoryKeys.suggest,
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await getSupabase()
        .from("profiles")
        .select("ai_memory_suggest")
        .maybeSingle();
      if (error) throw error;
      return data?.ai_memory_suggest ?? true;
    },
  });
}

/** Suggestions waiting for an answer. Kept on this device only, never on the server. */
export function useMemoryCandidates(): MemoryCandidate[] {
  const { data } = useQuery<MemoryCandidate[]>({
    queryKey: memoryKeys.candidates,
    queryFn: () => [],
    enabled: false,
  });
  return data ?? [];
}
