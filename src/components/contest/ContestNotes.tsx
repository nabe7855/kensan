"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { contestDetails, DETAIL_LIMITS, type Contest } from "@/lib/contest";
import { usePosePhotos, useSignedUrls } from "@/lib/queries/photos";
import { cn } from "@/lib/utils";
import { useContestActions } from "./useContestActions";

const input =
  "border-border bg-bg text-fg placeholder:text-ghost focus:border-accent w-full rounded-md border px-3 text-base focus:outline-none";
const UNSET = "未設定";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-border flex min-h-12 items-baseline justify-between gap-4 border-b py-2 last:border-b-0">
      <span className="text-muted shrink-0 text-sm">{label}</span>
      <span className="min-w-0 text-right text-sm leading-relaxed whitespace-pre-wrap">
        {children}
      </span>
    </div>
  );
}

const kg = (n: number | null) =>
  n === null ? (
    <span className="text-ghost">{UNSET}</span>
  ) : (
    <span className="num text-lg">
      {n.toFixed(1)}
      <span className="text-muted ml-0.5 text-[11px]">kg</span>
    </span>
  );
const text = (s: string | null) => s ?? <span className="text-ghost">{UNSET}</span>;

/** Name, date, category and place of a contest, editable after it was entered. */
export function ContestBasics({ contest, onDone }: { contest: Contest; onDone: () => void }) {
  const { saveContest } = useContestActions();
  const [name, setName] = useState(contest.name);
  const [date, setDate] = useState(contest.date);
  const [category, setCategory] = useState(contest.category ?? "");
  const [location, setLocation] = useState(contest.location ?? "");
  const ok = name.trim() !== "" && /^\d{4}-\d{2}-\d{2}$/.test(date);

  return (
    <form
      className="surface flex flex-col gap-3 px-4 py-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ok) return;
        await saveContest({
          ...contest,
          name: name.trim(),
          date,
          category: category.trim() || null,
          location: location.trim() || null,
        });
        onDone();
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="text-muted text-xs">大会名</span>
        <input
          required
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={cn(input, "h-12")}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-muted text-xs">大会日</span>
        <input
          type="date"
          required
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className={cn(input, "num h-12 text-lg [color-scheme:dark]")}
        />
      </label>
      {date !== contest.date && (
        <p className="text-muted text-xs leading-relaxed">
          日付を変えると、やることの日にちも新しい大会日に合わせて並び直します。チェック済みの記録は残ります。
        </p>
      )}
      <label className="flex flex-col gap-1">
        <span className="text-muted text-xs">カテゴリー</span>
        <input
          maxLength={40}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className={cn(input, "h-12")}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-muted text-xs">会場</span>
        <input
          maxLength={60}
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          className={cn(input, "h-12")}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          やめる
        </Button>
        <Button type="submit" disabled={!ok}>
          保存する
        </Button>
      </div>
    </form>
  );
}

/**
 * What this contest is aimed at and, once it is over, how it went and what to take from it.
 * The result is asked for only after the day itself.
 */
export function ContestNotes({ contest, over }: { contest: Contest; over: boolean }) {
  const { saveContest } = useContestActions();
  const [editing, setEditing] = useState(false);
  const initial = () => ({
    goal: contest.goal ?? "",
    targetWeight: contest.target_weight_kg?.toString() ?? "",
    result: contest.result ?? "",
    stageWeight: contest.stage_weight_kg?.toString() ?? "",
    reflection: contest.reflection ?? "",
  });
  const [draft, setDraft] = useState(initial);
  const set = (key: keyof ReturnType<typeof initial>) => (value: string) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const details = contestDetails(draft);
  const hasResult =
    contest.result !== null || contest.stage_weight_kg !== null || contest.reflection !== null;

  if (!editing) {
    return (
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-bold">目標{(over || hasResult) && "と結果"}</h2>
        <div className="surface flex flex-col px-4 py-1">
          <Row label="この大会の目標">{text(contest.goal)}</Row>
          <Row label="目標体重">{kg(contest.target_weight_kg)}</Row>
          {(over || hasResult) && (
            <>
              <Row label="結果">{text(contest.result)}</Row>
              <Row label="当日の体重">{kg(contest.stage_weight_kg)}</Row>
              <Row label="振り返り">{text(contest.reflection)}</Row>
            </>
          )}
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            setDraft(initial());
            setEditing(true);
          }}
        >
          {over ? "結果と振り返りを書く" : "目標を書く"}
        </Button>
      </section>
    );
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!details) return;
        await saveContest({ ...contest, ...details });
        setEditing(false);
      }}
    >
      <h2 className="text-base font-bold">目標{over && "と結果"}</h2>
      <div className="surface flex flex-col gap-3 px-4 py-4">
        <label className="flex flex-col gap-1">
          <span className="text-muted text-xs">この大会の目標</span>
          <textarea
            rows={2}
            maxLength={DETAIL_LIMITS.goal}
            value={draft.goal}
            onChange={(e) => set("goal")(e.target.value)}
            placeholder="予選通過、前回より背中の広がりを出す、など"
            className={cn(input, "py-2 leading-relaxed")}
          />
        </label>
        <label className="flex items-center justify-between gap-3">
          <span className="text-muted text-xs">目標体重（kg）</span>
          <input
            inputMode="decimal"
            value={draft.targetWeight}
            onChange={(e) => set("targetWeight")(e.target.value)}
            placeholder="任意"
            className={cn(input, "num h-12 w-28 text-right text-lg")}
          />
        </label>
        {over && (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-muted text-xs">結果</span>
              <input
                maxLength={DETAIL_LIMITS.result}
                value={draft.result}
                onChange={(e) => set("result")(e.target.value)}
                placeholder="5 位、予選通過、など"
                className={cn(input, "h-12")}
              />
            </label>
            <label className="flex items-center justify-between gap-3">
              <span className="text-muted text-xs">当日の体重（kg）</span>
              <input
                inputMode="decimal"
                value={draft.stageWeight}
                onChange={(e) => set("stageWeight")(e.target.value)}
                placeholder="任意"
                className={cn(input, "num h-12 w-28 text-right text-lg")}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-muted text-xs">振り返り（良かったこと・次に活かすこと）</span>
              <textarea
                rows={6}
                maxLength={DETAIL_LIMITS.reflection}
                value={draft.reflection}
                onChange={(e) => set("reflection")(e.target.value)}
                className={cn(input, "py-2 leading-relaxed")}
              />
            </label>
          </>
        )}
        {!details && <p className="text-warn text-xs">体重は 20〜300 kg で入れてください</p>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
          やめる
        </Button>
        <Button type="submit" disabled={!details}>
          保存する
        </Button>
      </div>
    </form>
  );
}

/** Posing photos taken on the contest day, straight from the album. */
export function ContestPhotos({ date }: { date: string }) {
  const photos = usePosePhotos();
  const shown = (photos.data ?? []).filter((p) => p.taken_on === date).slice(0, 12);
  const urls = useSignedUrls(shown.map((p) => p.path));

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-bold">当日の写真</h2>
      {shown.length > 0 ? (
        <ul className="grid grid-cols-3 gap-1.5">
          {shown.map((p) => {
            const url = urls.data?.[p.path];
            return (
              <li key={p.id} className="bg-card aspect-[3/4] overflow-hidden rounded-md">
                {url && (
                  // eslint-disable-next-line @next/next/no-img-element -- private, short-lived signed URL
                  <img
                    src={url}
                    alt={`${p.pose}（${p.taken_on}）`}
                    loading="lazy"
                    className="size-full object-cover"
                  />
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-ghost text-xs leading-relaxed">
          撮影日を大会の日（{date.replaceAll("-", "/")}
          ）にした写真が、ここに並びます。
        </p>
      )}
      <Button asChild variant="secondary">
        <Link href="/album">ポーズ写真を撮る・比べる</Link>
      </Button>
    </section>
  );
}
