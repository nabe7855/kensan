"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";
import { useSync } from "@/components/providers/SyncProvider";
import { getSupabase } from "@/lib/supabase/client";

export type Gym = { id: string; name: string };

const KEY = ["gyms"] as const;
const LAST_KEY = ["gyms", "last"] as const;

export function useGyms() {
  return useQuery({
    queryKey: KEY,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<Gym[]> => {
      const { data, error } = await getSupabase()
        .from("gyms")
        .select("id, name")
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });
}

/** The gym of the most recent workout that had one, offered when a new workout starts. */
export function useLastGymId() {
  return useQuery({
    queryKey: LAST_KEY,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await getSupabase()
        .from("workouts")
        .select("gym_id")
        .not("gym_id", "is", null)
        .order("started_at", { ascending: false })
        .limit(1);
      if (error) throw error;
      return data[0]?.gym_id ?? null;
    },
  });
}

export function useGymActions() {
  const queryClient = useQueryClient();
  const { userId } = useAppData();
  const { write } = useSync();

  const add = useCallback(
    async (name: string): Promise<Gym> => {
      const gym = { id: crypto.randomUUID(), name: name.trim() };
      queryClient.setQueryData<Gym[]>(KEY, (l = []) => [...l, gym]);
      await write({ table: "gyms", kind: "insert", payload: { ...gym, user_id: userId } });
      return gym;
    },
    [queryClient, userId, write],
  );

  const rename = useCallback(
    async (id: string, name: string) => {
      queryClient.setQueryData<Gym[]>(KEY, (l = []) =>
        l.map((g) => (g.id === id ? { ...g, name: name.trim() } : g)),
      );
      await write({
        table: "gyms",
        kind: "update",
        payload: { name: name.trim() },
        match: { id, user_id: userId },
      });
    },
    [queryClient, userId, write],
  );

  const remove = useCallback(
    async (id: string) => {
      queryClient.setQueryData<Gym[]>(KEY, (l = []) => l.filter((g) => g.id !== id));
      await write({ table: "gyms", kind: "delete", match: { id, user_id: userId } });
    },
    [queryClient, userId, write],
  );

  /** Mark every past workout that has no gym as done here. Needs a connection. */
  const adoptPastWorkouts = useCallback(
    async (id: string) => {
      const { error } = await getSupabase()
        .from("workouts")
        .update({ gym_id: id })
        .eq("user_id", userId)
        .is("gym_id", null);
      if (error) throw error;
      await queryClient.invalidateQueries();
    },
    [queryClient, userId],
  );

  /** Mark every past set of an exercise whose way of writing was never said. Needs a connection. */
  const adoptPastSets = useCallback(
    async (exerciseId: string, mode: "total" | "per_hand") => {
      const { error } = await getSupabase()
        .from("workout_sets")
        .update({ load_mode: mode })
        .eq("user_id", userId)
        .eq("exercise_id", exerciseId)
        .is("load_mode", null);
      if (error) throw error;
      await queryClient.invalidateQueries();
    },
    [queryClient, userId],
  );

  return { add, rename, remove, adoptPastWorkouts, adoptPastSets };
}
