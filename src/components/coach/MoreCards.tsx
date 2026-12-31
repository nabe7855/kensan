"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  CONTEST_CHANGE_KEYS,
  CONTEST_CHANGE_LABELS,
  MAX_ROUTINE_DAYS,
  NOTE_LIMITS,
  noteText,
  ROUTINE_TITLE_MAX,
  routinePayload,
  routineWhen,
  type ContestChangeKey,
  type ContestChangeProposal,
  type NoteProposal,
  type RoutineProposal,
} from "@/lib/ai/proposals-more";
import { cn } from "@/lib/utils";
import { dayLabel, field, Saved, Shell } from "./proposal-parts";
import { outcomeOf, useProposalActions, type CardState, type SaveOutcome } from "./useProposals";

const text =
  "border-border bg-bg text-fg focus:border-accent w-full rounded-md border px-3 py-2 text-base leading-relaxed focus:outline-none";

function Actions({
  busy,
  disabled,
  onSave,
  onEdit,
  onClose,
}: {
  busy: boolean;
  disabled: boolean;
  onSave: () => void;
  onEdit?: () => void;
  onClose: () => void;
}) {
  return (
    <div className="flex gap-2">
      <Button type="button" className="flex-1" disabled={disabled || busy} onClick={onSave}>
        {busy ? "保存中…" : "保存する"}
      </Button>
      {onEdit && (
        <Button type="button" variant="secondary" onClick={onEdit}>
          直す
        </Button>
      )}
      <Button type="button" variant="ghost" onClick={onClose}>
        やめる
      </Button>
    </div>
  );
}

/** A note for a day or for an exercise, in the person's own words. */
export function NoteCard({
  proposal: p,
  onClose,
}: {
  proposal: NoteProposal & { saved?: CardState };
  onClose: () => void;
}) {
  const { saveNote } = useProposalActions();
  const [draft, setDraft] = useState(p.text);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<SaveOutcome | null>(outcomeOf(p.saved));
  const [error, setError] = useState<string | null>(null);
  const limit = NOTE_LIMITS[p.target];
  const body = noteText(p.target, draft);
  const day = p.target === "day";

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const r = await saveNote(p, draft);
      if (r === "changed")
        setError(
          "その日のメモが、このカードを出したあとに変わっています。上書きしないよう保存を止めました。カードを閉じて、もう一度頼んでください",
        );
      else if (r) setOutcome(r);
      else setError(`メモは 1〜${limit} 文字で入れてください`);
    } catch {
      setError("保存できませんでした。もう一度お試しください");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell
      label="メモの確認"
      title={day ? `${dayLabel(p.date)} のメモ` : `${p.exercise_name} のメモ`}
    >
      {p.current && !outcome && (
        <p className="text-muted text-xs leading-relaxed">
          {day
            ? "すでにあるメモの後ろに足しています。保存すると、下の内容がその日のメモになります。"
            : `今のメモ「${p.current}」は、保存すると下の内容に書き換わります。`}
        </p>
      )}
      {outcome ? (
        <p className="text-sm leading-relaxed whitespace-pre-wrap">{body ?? p.text}</p>
      ) : (
        <label className="flex flex-col gap-1">
          <textarea
            aria-label="メモの内容"
            rows={day ? 4 : 2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className={text}
          />
          <span className={cn("num self-end text-xs", body ? "text-ghost" : "text-warn")}>
            {draft.trim().length} / {limit}
          </span>
        </label>
      )}
      {error && <p className="text-warn text-sm">{error}</p>}
      {outcome ? (
        <Saved
          outcome={outcome}
          href={day ? `/report/${p.date}` : "/training"}
          link={day ? "その日の記録を開く" : "トレーニングを開く"}
          onClose={onClose}
        />
      ) : (
        <Actions busy={busy} disabled={!body} onSave={() => void save()} onClose={onClose} />
      )}
    </Shell>
  );
}

/** A pre-contest routine item: what to do, and how many days before every contest. */
export function RoutineCard({
  proposal: p,
  onClose,
}: {
  proposal: RoutineProposal & { saved?: CardState };
  onClose: () => void;
}) {
  const { saveRoutine } = useProposalActions();
  const [draft, setDraft] = useState({
    title: p.routine.title,
    days: String(p.routine.days_before),
    daily: p.routine.daily,
  });
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<SaveOutcome | null>(outcomeOf(p.saved));
  const [error, setError] = useState<string | null>(null);
  const routine = routinePayload({
    id: p.routine.id,
    title: draft.title,
    days_before: draft.days.trim() === "" ? NaN : Number(draft.days),
    daily: draft.daily,
  });

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const r = routine ? await saveRoutine(p, routine) : null;
      if (r) setOutcome(r);
      else setError("内容を確かめてください");
    } catch {
      setError("保存できませんでした。もう一度お試しください");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell label="大会前のルーティンの確認" title="大会前のルーティン">
      {editing && !outcome ? (
        <div className="flex flex-col gap-2">
          <input
            aria-label="やること"
            maxLength={ROUTINE_TITLE_MAX}
            value={draft.title}
            onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
            className={cn(text, "h-12 py-0")}
          />
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm">
              大会の
              <input
                aria-label="大会の何日前か"
                inputMode="numeric"
                value={draft.days}
                onChange={(e) => setDraft((d) => ({ ...d, days: e.target.value }))}
                className={cn(field, "w-20")}
              />
              日前
            </label>
            <label className="flex min-h-12 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.daily}
                onChange={(e) => setDraft((d) => ({ ...d, daily: e.target.checked }))}
                className="accent-accent size-6"
              />
              そこから毎日
            </label>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-0.5">
          <p className="text-base">{routine?.title ?? draft.title}</p>
          {routine && <p className="num text-muted text-sm">大会の{routineWhen(routine)}</p>}
        </div>
      )}
      {!outcome && (
        <p className={cn("text-xs leading-relaxed", routine ? "text-muted" : "text-warn")}>
          {routine
            ? "すべての大会に共通です。日にちが来ると、大会の「やること」に並びます。"
            : `やることは 1〜${ROUTINE_TITLE_MAX} 文字、日数は 0〜${MAX_ROUTINE_DAYS} の整数で入れてください`}
        </p>
      )}
      {error && <p className="text-warn text-sm">{error}</p>}
      {outcome ? (
        <Saved outcome={outcome} href="/contest" link="大会を開く" onClose={onClose} />
      ) : (
        <Actions
          busy={busy}
          disabled={!routine}
          onSave={() => void save()}
          onEdit={editing ? undefined : () => setEditing(true)}
          onClose={onClose}
        />
      )}
    </Shell>
  );
}

const shown = (key: ContestChangeKey, v: string | number | null | undefined) => {
  if (v === null || v === undefined || v === "") return null;
  if (key === "date") return String(v).replaceAll("-", "/");
  if (key === "target_weight_kg" || key === "stage_weight_kg") return `${Number(v).toFixed(1)} kg`;
  return String(v);
};

/** A change to a contest that exists: what each item is now, and what it becomes. */
export function ContestChangeCard({
  proposal: p,
  onClose,
}: {
  proposal: ContestChangeProposal & { saved?: CardState };
  onClose: () => void;
}) {
  const { saveContestChange } = useProposalActions();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<SaveOutcome | null>(outcomeOf(p.saved));
  const [error, setError] = useState<string | null>(null);
  const keys = CONTEST_CHANGE_KEYS.filter((k) => p.changes[k] !== undefined);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const r = await saveContestChange(p);
      if (r === "duplicate") setError("同じ名前・同じ日の大会がすでに登録されています");
      else if (r === "gone") setError("この大会は見つかりません。削除されている可能性があります");
      else setOutcome(r);
    } catch {
      setError("保存できませんでした。もう一度お試しください");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell label="大会の変更の確認" title="大会の変更">
      <p className="text-sm">
        {p.name}
        <span className="num text-muted ml-2">{p.date.replaceAll("-", "/")}</span>
      </p>
      <ul className="flex flex-col">
        {keys.map((k) => {
          const was = shown(k, p.before[k]);
          return (
            <li key={k} className="border-border flex flex-col gap-1 border-b py-2 last:border-b-0">
              <span className="text-muted text-xs">{CONTEST_CHANGE_LABELS[k]}</span>
              <span className={cn("text-xs break-words", was ? "text-muted" : "text-ghost")}>
                今：{was ?? "未設定"}
              </span>
              <span className="text-base leading-relaxed break-words whitespace-pre-wrap">
                {shown(k, p.changes[k])}
              </span>
            </li>
          );
        })}
      </ul>
      {!outcome && (
        <p className="text-muted text-xs leading-relaxed">
          {p.changes.date !== undefined
            ? "日付を変えると、カウントダウンと「やること」の日にちもその日に合わせて変わります。"
            : "ここにある項目だけが変わります。ほかの内容はそのままです。"}
        </p>
      )}
      {error && <p className="text-warn text-sm">{error}</p>}
      {outcome ? (
        <Saved
          outcome={outcome}
          href={`/contest/${p.contest_id}`}
          link="大会を開く"
          onClose={onClose}
        />
      ) : (
        <Actions busy={busy} disabled={false} onSave={() => void save()} onClose={onClose} />
      )}
    </Shell>
  );
}
