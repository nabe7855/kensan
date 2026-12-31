"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  BOWEL_LABELS,
  CHECKIN_KEYS,
  CHECKIN_LABELS,
  checkinPayload,
  checkinValueLabel,
  eatenAtISO,
  MAX_GRAMS,
  mealItemsValid,
  mealTotals,
  SALT_LABELS,
  type CheckinFields,
  type CheckinKey,
  type CheckinProposal,
  type MealProposal,
} from "@/lib/ai/proposals";
import { todayISO } from "@/lib/prep";
import { cn } from "@/lib/utils";
import { useProposalActions, type SaveOutcome, type StoredProposal } from "./useProposals";

const WEEKDAYS = "日月火水木金土";
const dayLabel = (date: string) => {
  const today = todayISO();
  const md = `${Number(date.slice(5, 7))}/${Number(date.slice(8))}（${WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]}）`;
  return date === today ? `今日 ${md}` : md;
};

const OUTCOME: Record<SaveOutcome, string> = {
  confirmed: "保存しました。保存された内容を読み直して、確認できています",
  queued: "この端末に保存しました。通信が戻ると送信されます",
  unconfirmed: "保存の確認ができませんでした。リンク先の画面で内容を確かめてください",
};

function Shell({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className="surface border-l-accent flex flex-col gap-3 border-l-2 px-4 py-4"
    >
      <div className="flex flex-col gap-0.5">
        <p className="text-muted text-xs">この内容で記録しますか？ まだ保存していません</p>
        <h2 className="text-base font-bold">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Saved({
  outcome,
  href,
  link,
  onClose,
}: {
  outcome: SaveOutcome;
  href: string;
  link: string;
  onClose: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className={cn("text-sm leading-relaxed", outcome === "unconfirmed" && "text-warn")}>
        {OUTCOME[outcome]}
      </p>
      <div className="flex gap-2">
        <Button asChild variant="secondary" className="flex-1">
          <Link href={href}>{link}</Link>
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          閉じる
        </Button>
      </div>
    </div>
  );
}

const field =
  "border-border bg-bg text-fg num h-12 rounded-md border px-3 text-right text-lg focus:border-accent focus:outline-none [color-scheme:dark]";

function CheckinCard({
  proposal: p,
  onClose,
}: {
  proposal: CheckinProposal & { saved?: SaveOutcome };
  onClose: () => void;
}) {
  const { saveCheckin } = useProposalActions();
  const [fields, setFields] = useState<CheckinFields>(p.fields);
  const [weight, setWeight] = useState(p.fields.weight_kg?.toFixed(1) ?? "");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<SaveOutcome | null>(p.saved ?? null);
  const [error, setError] = useState<string | null>(null);

  const keys = CHECKIN_KEYS.filter((k) => p.fields[k] !== undefined);
  const current: CheckinFields =
    p.fields.weight_kg === undefined
      ? fields
      : { ...fields, weight_kg: weight.trim() === "" ? NaN : Number(weight) };
  const ok = checkinPayload(current) !== null;
  const set = (k: CheckinKey, v: CheckinFields[CheckinKey]) => setFields((f) => ({ ...f, [k]: v }));

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const r = await saveCheckin(p, current);
      if (r) setOutcome(r);
      else setError("内容を確かめてください");
    } catch {
      setError("保存できませんでした。もう一度お試しください");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell
      label="体重・コンディションの記録の確認"
      title={`${dayLabel(p.date)} の体重・コンディション`}
    >
      <ul className="flex flex-col">
        {keys.map((k) => (
          <li
            key={k}
            className="border-border grid min-h-12 grid-cols-[1fr_auto] items-center gap-x-3 border-b py-1.5 last:border-b-0"
          >
            <span className="text-sm">{CHECKIN_LABELS[k]}</span>
            {!editing || outcome ? (
              <span className="num text-lg">{checkinValueLabel(k, current[k])}</span>
            ) : k === "weight_kg" ? (
              <input
                inputMode="decimal"
                aria-label="体重（kg）"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className={cn(field, "w-28")}
              />
            ) : (
              <select
                aria-label={CHECKIN_LABELS[k]}
                value={String(fields[k])}
                onChange={(e) =>
                  set(
                    k,
                    k === "bowel" || k === "salt_level"
                      ? (e.target.value as never)
                      : Number(e.target.value),
                  )
                }
                className={cn(field, "w-28 text-base")}
              >
                {(k === "bowel"
                  ? Object.entries(BOWEL_LABELS)
                  : k === "salt_level"
                    ? Object.entries(SALT_LABELS)
                    : [1, 2, 3, 4, 5].map((n) => [String(n), `${n} / 5`])
                ).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )}
            {p.current[k] !== undefined && !outcome && (
              <span className="text-muted col-span-2 text-xs">
                今の記録 {checkinValueLabel(k, p.current[k])} を書き換えます
              </span>
            )}
          </li>
        ))}
      </ul>
      {p.weight_note && !outcome && (
        <p className="text-warn text-xs leading-relaxed">{p.weight_note}</p>
      )}
      <p className="text-ghost text-xs leading-relaxed">
        ここにない項目（メモや痛みなど）は、その日の記録のまま変わりません。
      </p>
      {error && <p className="text-warn text-sm">{error}</p>}
      {outcome ? (
        <Saved outcome={outcome} href="/condition" link="コンディションを開く" onClose={onClose} />
      ) : (
        <div className="flex gap-2">
          <Button
            type="button"
            className="flex-1"
            disabled={!ok || busy}
            onClick={() => void save()}
          >
            {busy ? "保存中…" : "保存する"}
          </Button>
          {!editing && (
            <Button type="button" variant="secondary" onClick={() => setEditing(true)}>
              直す
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={onClose}>
            やめる
          </Button>
        </div>
      )}
    </Shell>
  );
}

function MealCard({
  proposal: p,
  onClose,
}: {
  proposal: MealProposal & { saved?: SaveOutcome };
  onClose: () => void;
}) {
  const { saveMeal } = useProposalActions();
  const [items, setItems] = useState(p.items.map((i) => ({ ...i, text: String(i.grams) })));
  const [time, setTime] = useState(p.time ?? "");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<SaveOutcome | null>(p.saved ?? null);
  const [error, setError] = useState<string | null>(null);

  const parsed = items.map((i) => ({ ...i, grams: i.text.trim() === "" ? NaN : Number(i.text) }));
  const valid = mealItemsValid(parsed);
  const keepsTime = !!p.existing?.eaten;
  const timed = keepsTime || eatenAtISO(p.date, time || null) !== null;
  const totals = valid ? mealTotals(parsed) : null;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const r = await saveMeal(p, parsed, time || null);
      if (r) setOutcome(r);
      else setError("量と時刻を確かめてください");
    } catch {
      setError("保存できませんでした。もう一度お試しください");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell label="食事の記録の確認" title={`${dayLabel(p.date)}「${p.slot}」の食事`}>
      <ul className="flex flex-col">
        {items.map((i) => (
          <li
            key={i.id}
            className="border-border grid min-h-14 grid-cols-[1fr_auto_auto] items-center gap-2 border-b py-1.5 last:border-b-0"
          >
            <span className="text-sm leading-snug">{i.name}</span>
            {outcome ? (
              <span className="num text-lg">
                {i.text}
                <span className="text-muted ml-0.5 text-[11px]">g</span>
              </span>
            ) : (
              <>
                <label className="flex items-center gap-1">
                  <input
                    inputMode="numeric"
                    aria-label={`${i.name} の量（g）`}
                    value={i.text}
                    onChange={(e) =>
                      setItems((l) =>
                        l.map((x) => (x.id === i.id ? { ...x, text: e.target.value } : x)),
                      )
                    }
                    className={cn(field, "w-20")}
                  />
                  <span className="text-muted text-xs">g</span>
                </label>
                <button
                  type="button"
                  aria-label={`${i.name} を外す`}
                  disabled={items.length === 1}
                  onClick={() => setItems((l) => l.filter((x) => x.id !== i.id))}
                  className="text-ghost flex size-12 items-center justify-center disabled:opacity-30"
                >
                  <X aria-hidden className="size-5" />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>

      {totals ? (
        <p className="num text-muted text-sm">
          <span className="text-fg text-lg">{totals.kcal.toLocaleString("ja-JP")}</span> kcal　P{" "}
          {totals.protein_g}　F {totals.fat_g}　C {totals.carb_g} g
        </p>
      ) : (
        <p className="text-warn text-xs">量は 1〜{MAX_GRAMS} g で入れてください</p>
      )}

      {!outcome && !keepsTime && (
        <label className="flex min-h-12 items-center justify-between gap-3">
          <span className="text-sm">食べた時刻</span>
          <input
            type="time"
            aria-label="食べた時刻"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className={cn(field, "w-32")}
          />
        </label>
      )}
      {!outcome && !keepsTime && !timed && (
        <p className="text-muted text-xs leading-relaxed">
          時刻は推測で入れていません。食べた時刻を入れると保存できます
        </p>
      )}
      {p.existing && !outcome && (
        <p className="text-muted text-xs leading-relaxed">
          この枠にはすでに {p.existing.items} 品の
          {p.existing.eaten ? "記録" : "予定"}
          があります。保存するとそこに追加され、今あるものは消えません。
          {!p.existing.eaten && "予定の分も、食べたものとして数えられます。"}
        </p>
      )}
      <p className="text-ghost text-xs leading-relaxed">
        栄養は登録されている食品の値から、アプリが計算しています。
      </p>
      {error && <p className="text-warn text-sm">{error}</p>}
      {outcome ? (
        <Saved outcome={outcome} href="/nutrition" link="食事を開く" onClose={onClose} />
      ) : (
        <div className="flex gap-2">
          <Button
            type="button"
            className="flex-1"
            disabled={!valid || !timed || busy}
            onClick={() => void save()}
          >
            {busy ? "保存中…" : "保存する"}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            やめる
          </Button>
        </div>
      )}
    </Shell>
  );
}

/** One record the coach proposed. Nothing is stored unless 保存する is pressed. */
export function ProposalCard({
  proposal,
  onClose,
}: {
  proposal: StoredProposal;
  onClose: () => void;
}) {
  return proposal.kind === "checkin" ? (
    <CheckinCard proposal={proposal} onClose={onClose} />
  ) : (
    <MealCard proposal={proposal} onClose={onClose} />
  );
}
