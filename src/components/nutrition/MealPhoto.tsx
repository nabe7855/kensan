"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { startGrams, typedGrams, type PhotoItem } from "@/lib/ai/meal-photo";
import { macrosFor, sumMacros, type Food } from "@/lib/nutrition";
import { cn } from "@/lib/utils";
import { AiPhotoButton, postPhoto } from "./AiPhotoButton";

/** Photo of the meal → what it shows, matched to registered foods. Nothing is saved here. */
export function MealPhotoButton({ onRead }: { onRead: (items: PhotoItem[]) => void }) {
  return (
    <AiPhotoButton
      label="食事の写真から候補を出す"
      hint="料理が全部入るように、上から撮ってください。量は目安なので、あとで直せます"
      purpose="写っている食べ物を読み取ります"
      // About 1,300 tokens a photo: enough to tell dishes apart, and a tenth of a yen.
      maxEdge={1024}
      variant="outline"
      onPhoto={async (data) => {
        const { items } = await postPhoto<{ items?: PhotoItem[] }>("/api/ai/meal-photo", data);
        if (!items?.length) throw new Error("読み取れませんでした。検索から追加してください");
        onRead(items);
      }}
    />
  );
}

type Row = { on: boolean; foodId: string | null; grams: string };

const rowFor = (item: PhotoItem): Row => {
  const food = item.candidates[0];
  return {
    on: !!food,
    foodId: food?.id ?? null,
    grams: food ? String(startGrams(item, food)) : "",
  };
};

/**
 * What the photo showed, for the person to correct before anything is added: which registered
 * food each thing is, and how much. A thing with no registered match can't be added from here.
 */
export function MealPhotoReview({
  items,
  onAdd,
  onBack,
}: {
  items: PhotoItem[];
  onAdd: (items: { food: Food; grams: number }[]) => void;
  onBack: () => void;
}) {
  const [rows, setRows] = useState<Row[]>(() => items.map(rowFor));
  const patch = (i: number, next: Partial<Row>) =>
    setRows((list) => list.map((r, j) => (j === i ? { ...r, ...next } : r)));

  const chosen = rows.flatMap((r, i) => {
    const food = items[i]!.candidates.find((f) => f.id === r.foodId);
    return r.on && food ? [{ food, grams: typedGrams(r.grams) }] : [];
  });
  const ready = chosen.flatMap((c) => (c.grams ? [{ food: c.food, grams: c.grams }] : []));
  const invalid = chosen.length !== ready.length;
  const total = sumMacros(ready.map((c) => macrosFor(c.food, c.grams)));
  const missing = items.filter((it) => it.candidates.length === 0).length;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className="text-muted shrink-0 text-xs leading-relaxed">
        写真から読み取った候補です。量は見た目からの目安なので、食べた量に直してから追加してください。
      </p>
      <ul className="mt-2 flex flex-1 flex-col gap-2 overflow-y-auto pb-2">
        {items.map((item, i) => {
          const row = rows[i]!;
          const food = item.candidates.find((f) => f.id === row.foodId) ?? null;
          const grams = typedGrams(row.grams);
          const m = food && grams ? macrosFor(food, grams) : null;
          return (
            <li key={item.name} className="surface flex flex-col gap-2 px-3 py-3">
              <label className="flex min-h-12 items-center gap-3">
                <input
                  type="checkbox"
                  checked={row.on}
                  disabled={!food}
                  onChange={(e) => patch(i, { on: e.target.checked })}
                  className="accent-accent size-6 shrink-0"
                />
                <span className="flex min-w-0 flex-col">
                  <span className="text-base font-bold">{item.name}</span>
                  <span className="text-ghost text-xs">
                    {item.count ? `${item.count} 個くらい` : ""}
                    {item.count && item.grams ? "・" : ""}
                    {item.grams ? `見た目で約 ${item.grams}g` : ""}
                    {!item.count && !item.grams && "量は読み取れませんでした"}
                  </span>
                </span>
              </label>
              {item.candidates.length === 0 ? (
                <p className="text-muted text-xs leading-relaxed">
                  登録されている食品に見つかりませんでした。栄養は推測せず、ここでは追加しません。戻って検索するか、マイ食品として登録してください。
                </p>
              ) : (
                <div className={cn("flex items-end gap-2", !row.on && "opacity-50")}>
                  <label className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-muted text-xs">登録されている食品</span>
                    <select
                      value={row.foodId ?? ""}
                      onChange={(e) => {
                        const next = item.candidates.find((f) => f.id === e.target.value);
                        if (next)
                          patch(i, { foodId: next.id, grams: String(startGrams(item, next)) });
                      }}
                      className="border-border bg-bg text-fg focus:border-accent h-12 w-full rounded-md border px-2 text-sm focus:outline-none"
                    >
                      {item.candidates.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                          {f.user_id ? "（マイ食品）" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex w-24 shrink-0 flex-col gap-1">
                    <span className="text-muted text-xs">量（g）</span>
                    <input
                      inputMode="numeric"
                      value={row.grams}
                      onChange={(e) => patch(i, { grams: e.target.value })}
                      aria-invalid={row.on && !grams}
                      className={cn(
                        "num bg-bg text-fg focus:border-accent h-12 w-full rounded-md border px-2 text-right text-lg focus:outline-none",
                        row.on && !grams ? "border-warn" : "border-border",
                      )}
                    />
                  </label>
                </div>
              )}
              {row.on && m && (
                <p className="num text-ghost text-xs">
                  {Math.round(m.kcal)}kcal・P{Math.round(m.protein_g)} F{Math.round(m.fat_g)} C
                  {Math.round(m.carb_g)}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <div className="border-border flex shrink-0 flex-col gap-2 border-t py-3">
        <p className={cn("num text-xs", invalid ? "text-warn" : "text-muted")}>
          {invalid
            ? "量は 1〜2000 の数字で入れてください"
            : `合計 ${Math.round(total.kcal)}kcal・P${Math.round(total.protein_g)} F${Math.round(total.fat_g)} C${Math.round(total.carb_g)}`}
          {!invalid && missing > 0 && `（見つからなかった ${missing} 件を除く）`}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="ghost" onClick={onBack}>
            戻る
          </Button>
          <Button
            type="button"
            disabled={invalid || ready.length === 0}
            onClick={() => onAdd(ready)}
          >
            {ready.length} 件を追加
          </Button>
        </div>
      </div>
    </div>
  );
}
