"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";
import { useSync } from "@/components/providers/SyncProvider";
import {
  checkinPayload,
  contestPayload,
  eatenAtISO,
  mealItemsValid,
  targetRow,
  workoutDraft,
  type CheckinFields,
  type CheckinProposal,
  type ContestProposal,
  type MealProposal,
  type RecordProposal,
  type TargetProposal,
  type TargetRow,
  type WorkoutProposal,
} from "@/lib/ai/proposals";
import {
  CONTEST_CHANGE_KEYS,
  noteText,
  routinePayload,
  type ContestChangeProposal,
  type NoteProposal,
  type RoutineProposal,
} from "@/lib/ai/proposals-more";
import { NO_DETAILS, type Contest, type ContestBase, type Routine } from "@/lib/contest";
import { mealLogId, type Target } from "@/lib/nutrition";
import { todayISO } from "@/lib/prep";
import { contestKeys } from "@/lib/queries/contests";
import { nutritionKeys } from "@/lib/queries/nutrition";
import { trainingKeys } from "@/lib/queries/training";
import { getSupabase } from "@/lib/supabase/client";
import { readActiveWorkout, saveActiveWorkout } from "@/lib/useActiveWorkout";

const key = ["ai-record-proposals"] as const;

/** Where a saved card stands: read back from the server, or still waiting on this device. */
export type SaveOutcome = "confirmed" | "queued" | "unconfirmed";

/** A workout card is not saved here: it is opened in the workout screen, which saves it. */
export type CardState = SaveOutcome | "opened";
export const outcomeOf = (s: CardState | undefined): SaveOutcome | null =>
  s && s !== "opened" ? s : null;

/** A card on this device. Once saved it is marked, so it can't be saved a second time. */
export type StoredProposal = RecordProposal & { saved?: CardState };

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
    <S extends CardState>(id: string, saved: S, as: object): S => {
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

  /** Puts the workout in the workout screen as a draft; that screen checks and saves it. */
  const openWorkout = useCallback(
    async (
      p: WorkoutProposal,
      start: string | null,
      minutes: number | null,
    ): Promise<"opened" | "busy" | null> => {
      const draft = workoutDraft(p, start, minutes);
      if (!draft) return null;
      if (await readActiveWorkout()) return "busy";
      await saveActiveWorkout(draft);
      return mark(p.id, "opened", { start, minutes });
    },
    [mark],
  );

  /** Where an opened workout card stands now: still a draft, recorded, or thrown away. */
  const workoutState = useCallback(
    async (p: WorkoutProposal): Promise<"draft" | "saved" | "gone"> => {
      if ((await readActiveWorkout())?.id === p.workout_id) return "draft";
      if (!navigator.onLine) return "gone";
      const { data } = await getSupabase()
        .from("workouts")
        .select("id")
        .eq("id", p.workout_id)
        .maybeSingle();
      return data ? "saved" : "gone";
    },
    [],
  );

  const saveTargets = useCallback(
    async (p: TargetProposal, rows: TargetRow[]): Promise<SaveOutcome | null> => {
      const checked = rows.map((r) => targetRow(r.day_type, r.kcal, r.protein_g, r.fat_g));
      if (checked.length === 0 || checked.some((r) => r === null)) return null;
      const next = checked as TargetRow[];
      // A new row from today: what was the target until now stays in the history.
      const from = todayISO();
      queryClient.setQueryData<Target[]>(nutritionKeys.targets, (t) => [
        ...next.map((r) => ({ ...r, effective_from: from })),
        ...(t ?? []).filter(
          (x) => x.effective_from !== from || !next.some((r) => r.day_type === x.day_type),
        ),
      ]);
      await write({
        table: "nutrition_targets",
        kind: "upsert",
        onConflict: "user_id,effective_from,day_type",
        payload: next.map((r) => ({ ...r, user_id: userId, effective_from: from })),
      });
      if (!navigator.onLine) return mark(p.id, "queued", { rows: next });
      const { data, error } = await getSupabase()
        .from("nutrition_targets")
        .select("day_type, kcal, protein_g, fat_g, carb_g")
        .eq("effective_from", from);
      if (error || !data) return mark(p.id, "unconfirmed", { rows: next });
      const same = next.every((r) =>
        data.some(
          (d) =>
            d.day_type === r.day_type &&
            Number(d.kcal) === r.kcal &&
            Number(d.protein_g) === r.protein_g &&
            Number(d.fat_g) === r.fat_g &&
            Number(d.carb_g) === r.carb_g,
        ),
      );
      return mark(p.id, same ? "confirmed" : "unconfirmed", { rows: next });
    },
    [mark, queryClient, userId, write],
  );

  const saveContest = useCallback(
    async (p: ContestProposal, edited: ContestBase): Promise<SaveOutcome | "duplicate" | null> => {
      const c = contestPayload({ ...edited, id: p.contest.id }, todayISO());
      if (!c) return null;
      // Checked again here: the name or date may have been edited on the card.
      const known = queryClient.getQueryData<Contest[]>(contestKeys.all) ?? [];
      const twin = (x: { id: string; name: string; date: string }) =>
        x.id !== c.id && x.date === c.date && x.name.trim() === c.name;
      if (known.some(twin)) return "duplicate";
      if (navigator.onLine) {
        const { data } = await getSupabase()
          .from("contests")
          .select("id, name, date")
          .eq("date", c.date);
        if (data?.some(twin)) return "duplicate";
      }
      queryClient.setQueryData<Contest[]>(contestKeys.all, (list = []) =>
        [...list.filter((x) => x.id !== c.id), { ...NO_DETAILS, ...c }].sort((a, b) =>
          a.date.localeCompare(b.date),
        ),
      );
      // A new contest: only what it is entered as. Goal and result are filled in on its screen.
      await write({ table: "contests", kind: "upsert", payload: { ...c, user_id: userId } });
      if (!navigator.onLine) return mark(p.id, "queued", { contest: c });
      const { data, error } = await getSupabase()
        .from("contests")
        .select("name, date")
        .eq("id", c.id)
        .maybeSingle();
      const same = !error && data?.name === c.name && data?.date === c.date;
      return mark(p.id, same ? "confirmed" : "unconfirmed", { contest: c });
    },
    [mark, queryClient, userId, write],
  );

  const saveNote = useCallback(
    async (p: NoteProposal, text: string): Promise<SaveOutcome | "changed" | null> => {
      const body = noteText(p.target, text);
      if (!body) return null;
      if (p.target === "day") {
        // The card's text was built on the note as it was then. If the note has changed since
        // (another card, or the day's own screen), saving would drop what was added.
        if (navigator.onLine) {
          const now = await getSupabase()
            .from("daily_checkins")
            .select("note")
            .eq("date", p.date)
            .maybeSingle();
          if (!now.error && (now.data?.note?.trim() || null) !== p.current) return "changed";
        }
        // Only the note is sent, so the rest of that day's record stays as it is.
        await write({
          table: "daily_checkins",
          kind: "upsert",
          onConflict: "user_id,date",
          payload: { user_id: userId, date: p.date, note: body },
        });
        if (!navigator.onLine) return mark(p.id, "queued", { text: body });
        const { data, error } = await getSupabase()
          .from("daily_checkins")
          .select("note")
          .eq("date", p.date)
          .maybeSingle();
        return mark(p.id, !error && data?.note === body ? "confirmed" : "unconfirmed", {
          text: body,
        });
      }
      queryClient.setQueryData<Record<string, string>>(
        trainingKeys.notes,
        (m) => m && { ...m, [p.exercise_id]: body },
      );
      await write({
        table: "exercise_notes",
        kind: "upsert",
        onConflict: "user_id,exercise_id",
        payload: { user_id: userId, exercise_id: p.exercise_id, note: body },
      });
      if (!navigator.onLine) return mark(p.id, "queued", { text: body });
      const { data, error } = await getSupabase()
        .from("exercise_notes")
        .select("note")
        .eq("exercise_id", p.exercise_id)
        .maybeSingle();
      return mark(p.id, !error && data?.note === body ? "confirmed" : "unconfirmed", {
        text: body,
      });
    },
    [mark, queryClient, userId, write],
  );

  const saveRoutine = useCallback(
    async (p: RoutineProposal, edited: Omit<Routine, "id">): Promise<SaveOutcome | null> => {
      const r = routinePayload({ ...edited, id: p.routine.id });
      if (!r) return null;
      queryClient.setQueryData<Routine[]>(
        contestKeys.routines,
        (list) =>
          list &&
          [...list.filter((x) => x.id !== r.id), r].sort((a, b) => b.days_before - a.days_before),
      );
      await write({
        table: "contest_routines",
        kind: "upsert",
        payload: { ...r, user_id: userId },
      });
      if (!navigator.onLine) return mark(p.id, "queued", { routine: r });
      const { data, error } = await getSupabase()
        .from("contest_routines")
        .select("title, days_before, daily")
        .eq("id", r.id)
        .maybeSingle();
      const same =
        !error &&
        data?.title === r.title &&
        data.days_before === r.days_before &&
        data.daily === r.daily;
      return mark(p.id, same ? "confirmed" : "unconfirmed", { routine: r });
    },
    [mark, queryClient, userId, write],
  );

  /** Changes only the items on the card; everything else on the contest stays as it is. */
  const saveContestChange = useCallback(
    async (p: ContestChangeProposal): Promise<SaveOutcome | "duplicate" | "gone"> => {
      const { changes } = p;
      const moved = changes.name !== undefined || changes.date !== undefined;
      // Checked against the contest as it is now, not as it was when the card was made: an
      // item the card leaves alone keeps its current value, which may have changed since.
      const clash = (list: { id: string; name: string; date: string }[]) => {
        const current = list.find((c) => c.id === p.contest_id);
        if (!current) return "gone" as const;
        const name = (changes.name ?? current.name).trim();
        const date = changes.date ?? current.date;
        return moved &&
          list.some((c) => c.id !== p.contest_id && c.date === date && c.name.trim() === name)
          ? ("duplicate" as const)
          : null;
      };
      const known = queryClient.getQueryData<Contest[]>(contestKeys.all);
      const local = known && clash(known);
      if (local) return local;
      if (navigator.onLine) {
        const { data, error } = await getSupabase().from("contests").select("id, name, date");
        const remote = !error && data ? clash(data) : null;
        if (remote) return remote;
      }
      queryClient.setQueryData<Contest[]>(
        contestKeys.all,
        (list) =>
          list &&
          list
            .map((c) => (c.id === p.contest_id ? { ...c, ...changes } : c))
            .sort((a, b) => a.date.localeCompare(b.date)),
      );
      await write({
        table: "contests",
        kind: "update",
        match: { id: p.contest_id, user_id: userId },
        payload: changes,
      });
      if (!navigator.onLine) return mark(p.id, "queued", {});
      const { data, error } = await getSupabase()
        .from("contests")
        .select(
          "name, date, category, location, goal, target_weight_kg, result, stage_weight_kg, reflection",
        )
        .eq("id", p.contest_id)
        .maybeSingle();
      const same =
        !error &&
        !!data &&
        CONTEST_CHANGE_KEYS.every((k) => {
          const want = changes[k];
          if (want === undefined) return true;
          return typeof want === "number" ? Number(data[k]) === want : data[k] === want;
        });
      return mark(p.id, same ? "confirmed" : "unconfirmed", {});
    },
    [mark, queryClient, userId, write],
  );

  return {
    add,
    drop,
    saveNote,
    saveRoutine,
    saveContestChange,
    saveCheckin,
    saveMeal,
    openWorkout,
    workoutState,
    saveTargets,
    saveContest,
  };
}
