"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";
import { useSync } from "@/components/providers/SyncProvider";
import {
  checkinPayload,
  eatenAtISO,
  mealItemsValid,
  type CheckinFields,
  type CheckinProposal,
  type MealProposal,
  type RecordProposal,
} from "@/lib/ai/proposals";
import { mealLogId } from "@/lib/nutrition";
import { getSupabase } from "@/lib/supabase/client";

const key = ["ai-record-proposals"] as const;

/** Where a saved card stands: read back from the server, or still waiting on this device. */
export type SaveOutcome = "confirmed" | "queued" | "unconfirmed";

/** A card on this device. Once saved it is marked, so it can't be saved a second time. */
export type StoredProposal = RecordProposal & { saved?: SaveOutcome };

/** Cards waiting for an answer. Kept on this device only, never on the server. */
export function useProposals(): StoredProposal[] {
  const { data } = useQuery<StoredProposal[]>({ queryKey: key, queryFn: () => [], enabled: false });
  return data ?? [];
}

/** Saving a card is the app's ordinary write as the signed-in person; the AI writes nothing. */
export function useProposalActions() {
  const queryClient = useQueryClient();
  const { userId } = useAppData();
  const { write } = useSync();

  const add = useCallback(
    (list: RecordProposal[]) => {
      if (list.length === 0) return;
      queryClient.setQueryData<RecordProposal[]>(key, (l = []) => [...l, ...list]);
    },
    [queryClient],
  );

  const drop = useCallback(
    (id: string) =>
      queryClient.setQueryData<RecordProposal[]>(key, (l = []) => l.filter((p) => p.id !== id)),
    [queryClient],
  );

  const mark = useCallback(
    (id: string, saved: SaveOutcome, as: Partial<CheckinProposal> | Partial<MealProposal>) => {
      // The card keeps what was actually saved, edits included.
      queryClient.setQueryData<StoredProposal[]>(key, (l = []) =>
        l.map((p) => (p.id === id ? ({ ...p, ...as, saved } as StoredProposal) : p)),
      );
      return saved;
    },
    [queryClient],
  );

  const saveCheckin = useCallback(
    async (p: CheckinProposal, fields: CheckinFields): Promise<SaveOutcome | null> => {
      const payload = checkinPayload(
        fields.weight_kg === undefined
          ? fields
          : { ...fields, weight_kg: Math.round(fields.weight_kg * 10) / 10 },
      );
      if (!payload) return null;
      // Only the items on the card are sent, so the rest of that day's record stays as it is.
      await write({
        table: "daily_checkins",
        kind: "upsert",
        onConflict: "user_id,date",
        payload: { user_id: userId, date: p.date, ...payload },
      });
      if (!navigator.onLine) return mark(p.id, "queued", { fields: payload });
      const { data, error } = await getSupabase()
        .from("daily_checkins")
        .select("weight_kg, sleep, mood, energy, hunger, bowel, salt_level")
        .eq("date", p.date)
        .maybeSingle();
      if (error || !data) return mark(p.id, "unconfirmed", { fields: payload });
      const row = data as Record<string, unknown>;
      const same = Object.entries(payload).every(([k, v]) =>
        typeof v === "number" ? Number(row[k]) === v : row[k] === v,
      );
      return mark(p.id, same ? "confirmed" : "unconfirmed", { fields: payload });
    },
    [mark, userId, write],
  );

  const saveMeal = useCallback(
    async (
      p: MealProposal,
      items: MealProposal["items"],
      time: string | null,
    ): Promise<SaveOutcome | null> => {
      const eatenAt = eatenAtISO(p.date, time);
      // A meal the slot already has as eaten keeps its own time.
      if (!mealItemsValid(items) || (!eatenAt && !p.existing?.eaten)) return null;
      const logId = mealLogId(userId, p.date, p.slot);
      await write({
        table: "meal_logs",
        kind: "upsert",
        onConflict: "user_id,date,slot",
        ignoreDuplicates: true,
        payload: { id: logId, user_id: userId, date: p.date, slot: p.slot, eaten_at: eatenAt },
      });
      if (p.existing && !p.existing.eaten && eatenAt) {
        await write({
          table: "meal_logs",
          kind: "update",
          match: { id: logId },
          payload: { eaten_at: eatenAt },
        });
      }
      await write({
        table: "meal_log_items",
        kind: "insert",
        payload: items.map((i) => ({
          id: i.id,
          user_id: userId,
          meal_log_id: logId,
          food_id: i.food_id,
          grams: Math.round(i.grams),
        })),
      });
      if (!navigator.onLine) return mark(p.id, "queued", { items, time });
      const { data, error } = await getSupabase()
        .from("meal_log_items")
        .select("id, grams")
        .in(
          "id",
          items.map((i) => i.id),
        );
      if (error || !data) return mark(p.id, "unconfirmed", { items, time });
      const same = items.every((i) =>
        data.some((d) => d.id === i.id && Number(d.grams) === Math.round(i.grams)),
      );
      return mark(p.id, same ? "confirmed" : "unconfirmed", { items, time });
    },
    [mark, userId, write],
  );

  return { add, drop, saveCheckin, saveMeal };
}
