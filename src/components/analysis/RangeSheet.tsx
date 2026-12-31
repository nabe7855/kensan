"use client";

import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { MAX_TARGET_SETS, validRange } from "@/lib/muscle-detail";

function Row({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  const step = (d: number) => onChange(Math.max(0, Math.min(MAX_TARGET_SETS, value + d)));
  return (
    <div className="flex items-center justify-between">
      <span className="text-base">{label}</span>
      <div className="grid grid-cols-[3rem_4rem_3rem] items-center gap-2">
        <button
          type="button"
          aria-label={`${label}を 1 減らす`}
          onClick={() => step(-1)}
          className="border-border text-muted active:bg-card flex h-12 items-center justify-center rounded-md border"
        >
          <Minus className="size-4" />
        </button>
        <span className="num text-center text-3xl" aria-live="polite">
          {value}
        </span>
        <button
          type="button"
          aria-label={`${label}を 1 増やす`}
          onClick={() => step(1)}
          className="border-border text-muted active:bg-card flex h-12 items-center justify-center rounded-md border"
        >
          <Plus className="size-4" />
        </button>
      </div>
    </div>
  );
}

/** Set, change or remove one weekly set range. */
export function RangeSheet({
  label,
  current,
  suggested,
  note,
  onSave,
  onClear,
  onClose,
}: {
  label: string;
  current: [number, number] | null;
  /** Where the steppers start when nothing is set yet. */
  suggested: [number, number];
  note: string;
  onSave: (min: number, max: number) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const [min, setMin] = useState((current ?? suggested)[0]);
  const [max, setMax] = useState((current ?? suggested)[1]);
  const ok = validRange(min, max);

  return (
    <Sheet title={`${label}の目標`} onClose={onClose}>
      <div className="flex flex-1 flex-col gap-5 overflow-y-auto pt-2 pb-4">
        <p className="text-muted text-sm leading-relaxed">
          1 週間のハードセット数の範囲を決めます。範囲なので、ぴったり合わせる必要はありません。
        </p>
        <div className="surface flex flex-col gap-4 px-4 py-4">
          <Row label="下限" value={min} onChange={setMin} />
          <Row label="上限" value={max} onChange={setMax} />
        </div>
        {!ok && <p className="text-warn text-sm">上限は下限以上、1 以上にしてください</p>}
        <p className="text-ghost text-xs leading-relaxed">{note}</p>
        <div className="mt-auto flex flex-col gap-2">
          <Button type="button" disabled={!ok} onClick={() => onSave(min, max)}>
            この範囲にする
          </Button>
          {current && (
            <Button type="button" variant="ghost" onClick={onClear}>
              目標を外す
            </Button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
