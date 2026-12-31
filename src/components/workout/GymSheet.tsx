"use client";

import { Check, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useGymActions, useGyms } from "@/lib/queries/gyms";
import { cn } from "@/lib/utils";

const MAX_NAME = 40;

/** Choose the gym for this workout; add, rename or delete gyms. */
export function GymSheet({
  current,
  onPick,
  onClose,
}: {
  current: string | null;
  onPick: (gymId: string | null) => void;
  onClose: () => void;
}) {
  const { data: gyms = [] } = useGyms();
  const { add, rename, remove, adoptPastWorkouts } = useGymActions();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function create() {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    const first = gyms.length === 0;
    const gym = await add(trimmed);
    setName("");
    onPick(gym.id);
    if (
      first &&
      window.confirm(
        `これまでのトレーニング（ジム未設定）も「${trimmed}」での記録にしますか？\n「キャンセル」なら、これからの記録だけに付きます。`,
      )
    ) {
      try {
        await adoptPastWorkouts(gym.id);
      } catch {
        window.alert(
          "これまでの記録には付けられませんでした。電波の良い場所でもう一度お試しください。",
        );
      }
    }
    setBusy(false);
  }

  const row = "flex min-h-14 w-full items-center gap-2 rounded-md border px-3 text-left text-base";

  return (
    <Sheet title="ジム" onClose={onClose}>
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto pb-6">
        <p className="text-muted text-xs leading-relaxed">
          マシンとケーブルの種目は、同じジムの記録どうしで「前回」や自己ベストを比べます。同じ名前でもジムが違うと重さの効き方が違うためです。バーベル・ダンベル・自重はジムをまたいで比べます。
        </p>
        <ul className="flex flex-col gap-2">
          <li>
            <button
              type="button"
              aria-pressed={current === null}
              onClick={() => {
                onPick(null);
                onClose();
              }}
              className={cn(row, current === null ? "border-accent" : "border-border text-muted")}
            >
              <span className="flex-1">ジムを決めない</span>
              {current === null && <Check aria-hidden className="text-accent size-5" />}
            </button>
          </li>
          {gyms.map((g) => (
            <li key={g.id} className="flex gap-1">
              <button
                type="button"
                aria-pressed={current === g.id}
                onClick={() => {
                  onPick(g.id);
                  onClose();
                }}
                className={cn(row, "flex-1", current === g.id ? "border-accent" : "border-border")}
              >
                <span className="min-w-0 flex-1 truncate">{g.name}</span>
                {current === g.id && <Check aria-hidden className="text-accent size-5" />}
              </button>
              <button
                type="button"
                aria-label={`${g.name}の名前を変える`}
                onClick={() => {
                  const next = window.prompt("ジムの名前", g.name)?.trim().slice(0, MAX_NAME);
                  if (next && next !== g.name) void rename(g.id, next);
                }}
                className="text-muted flex size-14 shrink-0 items-center justify-center"
              >
                <Pencil className="size-4" />
              </button>
              <button
                type="button"
                aria-label={`${g.name}を削除`}
                onClick={() => {
                  if (
                    !window.confirm(
                      `「${g.name}」を削除します。トレーニングの記録は消えませんが、このジムでの記録は「ジム未設定」に戻ります。元に戻せません。`,
                    )
                  )
                    return;
                  if (current === g.id) onPick(null);
                  void remove(g.id);
                }}
                className="text-muted flex size-14 shrink-0 items-center justify-center"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={MAX_NAME}
            placeholder="ジムの名前（例：〇〇ジム 渋谷）"
            aria-label="新しいジムの名前"
            className="border-border bg-card placeholder:text-ghost h-12 min-w-0 flex-1 rounded-md border px-3 text-base"
          />
          <Button type="submit" disabled={!name.trim() || busy}>
            追加
          </Button>
        </form>
      </div>
    </Sheet>
  );
}
