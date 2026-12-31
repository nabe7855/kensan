"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";
import { useSync } from "@/components/providers/SyncProvider";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { assignmentOf, DETAIL_MUSCLES, groupsOf, type DetailMuscle } from "@/lib/muscle-detail";
import { trainingKeys, type Exercise } from "@/lib/queries/training";
import { BODY_PARTS } from "@/lib/sessions";
import { cn } from "@/lib/utils";

const MAX_PRIME = 2;

function Picker({
  label,
  picked,
  disabled = [],
  onToggle,
}: {
  label: string;
  picked: DetailMuscle[];
  disabled?: DetailMuscle[];
  onToggle: (m: DetailMuscle) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-base font-bold">{label}</legend>
      {BODY_PARTS.map((part) => (
        <div key={part.key} className="grid grid-cols-[2.5rem_1fr] items-start gap-2">
          <span className="text-muted pt-3 text-xs">{part.label}</span>
          <div className="flex flex-wrap gap-1.5">
            {DETAIL_MUSCLES.filter((m) => m.part === part.key).map((m) => {
              const on = picked.includes(m.key);
              return (
                <button
                  key={m.key}
                  type="button"
                  aria-pressed={on}
                  disabled={disabled.includes(m.key)}
                  onClick={() => onToggle(m.key)}
                  className={cn(
                    "h-12 rounded-md border px-3 text-sm disabled:opacity-30",
                    on ? "border-accent bg-accent text-bg font-bold" : "border-border text-muted",
                  )}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </fieldset>
  );
}

/** Choose the prime movers and assists of one of the person's own exercises. */
export function MuscleEditor({ exercise, onClose }: { exercise: Exercise; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { userId } = useAppData();
  const { write } = useSync();
  const start = assignmentOf(exercise);
  const [prime, setPrime] = useState<DetailMuscle[]>(start.prime);
  const [assist, setAssist] = useState<DetailMuscle[]>(start.assist);
  const toggle = (list: DetailMuscle[], m: DetailMuscle) =>
    list.includes(m) ? list.filter((x) => x !== m) : [...list, m];

  async function save() {
    const rest = assist.filter((m) => !prime.includes(m));
    const patch = {
      prime_muscles: prime,
      assist_muscles: rest,
      muscle_groups: groupsOf(prime, rest),
    };
    queryClient.setQueryData<Exercise[]>(trainingKeys.exercises, (rows) =>
      rows?.map((e) => (e.id === exercise.id ? { ...e, ...patch } : e)),
    );
    onClose();
    await write({
      table: "exercises",
      kind: "update",
      match: { id: exercise.id, user_id: userId },
      payload: patch,
    });
  }

  return (
    <Sheet title="使う部位を決める" onClose={onClose}>
      <div className="flex flex-1 flex-col gap-5 overflow-y-auto pt-2 pb-4">
        <p className="text-muted text-sm leading-relaxed">
          {exercise.name_ja}
          のセットを、どの部位に数えるかを決めます。過去の記録にも同じ分け方が使われます（記録そのものは変わりません）。
        </p>
        <Picker
          label={`主動筋（${MAX_PRIME} つまで）`}
          picked={prime}
          onToggle={(m) =>
            setPrime((p) => (p.includes(m) || p.length < MAX_PRIME ? toggle(p, m) : p))
          }
        />
        <Picker
          label="補助で使う筋肉"
          picked={assist.filter((m) => !prime.includes(m))}
          disabled={prime}
          onToggle={(m) => setAssist((a) => toggle(a, m))}
        />
        <p className="text-ghost text-xs leading-relaxed">
          主動筋はいちばん効かせたい部位です。1
          セットは主動筋と補助のそれぞれに数えるので、主動筋を増やすほど合計は実際のセット数より多くなります。
        </p>
        <Button type="button" className="mt-auto" disabled={prime.length === 0} onClick={save}>
          この分け方にする
        </Button>
      </div>
    </Sheet>
  );
}
