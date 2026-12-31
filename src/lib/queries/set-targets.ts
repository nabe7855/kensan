"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";
import { useSync } from "@/components/providers/SyncProvider";
import type { SetTarget } from "@/lib/muscle-detail";
import { getSupabase } from "@/lib/supabase/client";

const KEY = ["muscle-set-targets"] as const;

/** Weekly set ranges the person set for themselves, by muscle or body part. */
export function useSetTargets() {
  return useQuery({
    queryKey: KEY,
    queryFn: async (): Promise<SetTarget[]> => {
      const { data, error } = await getSupabase()
        .from("muscle_set_targets")
        .select("key, min_sets, max_sets")
        .order("key");
      if (error) throw error;
      return data;
    },
  });
}

/** Optimistic writes for the ranges (queued offline). */
export function useSetTargetActions() {
  const queryClient = useQueryClient();
  const { userId } = useAppData();
  const { write } = useSync();

  const save = useCallback(
    async (t: SetTarget) => {
      queryClient.setQueryData<SetTarget[]>(KEY, (l = []) => [
        ...l.filter((x) => x.key !== t.key),
        t,
      ]);
      await write({
        table: "muscle_set_targets",
        kind: "upsert",
        payload: { ...t, user_id: userId },
        onConflict: "user_id,key",
      });
    },
    [queryClient, userId, write],
  );

  const clear = useCallback(
    async (key: string) => {
      queryClient.setQueryData<SetTarget[]>(KEY, (l = []) => l.filter((x) => x.key !== key));
      await write({
        table: "muscle_set_targets",
        kind: "delete",
        match: { user_id: userId, key },
      });
    },
    [queryClient, userId, write],
  );

  return { save, clear };
}
