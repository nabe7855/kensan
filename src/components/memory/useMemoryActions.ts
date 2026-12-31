"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";
import { useSync } from "@/components/providers/SyncProvider";
import type { Memory, MemoryCandidate } from "@/lib/ai/memory";
import { memoryKeys } from "@/lib/queries/memories";

/** Optimistic writes for the coach's memory (queued offline). */
export function useMemoryActions() {
  const queryClient = useQueryClient();
  const { userId } = useAppData();
  const { write } = useSync();

  const save = useCallback(
    async (m: Pick<Memory, "id" | "category" | "content" | "source">) => {
      const now = new Date().toISOString();
      queryClient.setQueryData<Memory[]>(memoryKeys.all, (list = []) => {
        const old = list.find((x) => x.id === m.id);
        return old
          ? list.map((x) => (x.id === m.id ? { ...x, ...m, updated_at: now } : x))
          : [...list, { ...m, created_at: now, updated_at: now }];
      });
      await write({
        table: "ai_memories",
        kind: "upsert",
        payload: {
          id: m.id,
          category: m.category,
          content: m.content,
          source: m.source,
          user_id: userId,
        },
      });
    },
    [queryClient, userId, write],
  );

  const remove = useCallback(
    async (id: string) => {
      queryClient.setQueryData<Memory[]>(memoryKeys.all, (l = []) => l.filter((x) => x.id !== id));
      // A waiting suggestion to replace it would bring it back.
      queryClient.setQueryData<MemoryCandidate[]>(memoryKeys.candidates, (l = []) =>
        l.filter((x) => x.id !== id),
      );
      await write({ table: "ai_memories", kind: "delete", match: { id, user_id: userId } });
    },
    [queryClient, userId, write],
  );

  const removeAll = useCallback(async () => {
    queryClient.setQueryData<Memory[]>(memoryKeys.all, []);
    queryClient.setQueryData<MemoryCandidate[]>(memoryKeys.candidates, []);
    await write({ table: "ai_memories", kind: "delete", match: { user_id: userId } });
  }, [queryClient, userId, write]);

  const setSuggest = useCallback(
    async (v: boolean) => {
      queryClient.setQueryData<boolean>(memoryKeys.suggest, v);
      await write({
        table: "profiles",
        kind: "update",
        match: { user_id: userId },
        payload: { ai_memory_suggest: v },
      });
    },
    [queryClient, userId, write],
  );

  const addCandidates = useCallback(
    (added: MemoryCandidate[]) => {
      const ids = new Set(added.map((c) => c.id));
      queryClient.setQueryData<MemoryCandidate[]>(memoryKeys.candidates, (l = []) => [
        ...l.filter((x) => !ids.has(x.id)),
        ...added,
      ]);
    },
    [queryClient],
  );

  const dropCandidate = useCallback(
    (id: string) =>
      queryClient.setQueryData<MemoryCandidate[]>(memoryKeys.candidates, (l = []) =>
        l.filter((x) => x.id !== id),
      ),
    [queryClient],
  );

  return { save, remove, removeAll, setSuggest, addCandidates, dropCandidate };
}
