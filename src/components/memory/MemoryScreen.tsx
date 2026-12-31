"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Toggle } from "@/components/settings/TrainingSettings";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cleanMemory, MAX_MEMORIES, MEMORY_CATEGORIES, type Memory } from "@/lib/ai/memory";
import { useMemories, useMemorySuggest } from "@/lib/queries/memories";
import { jstDate } from "@/lib/sessions";
import { MemoryFields } from "./MemoryFields";
import { useMemoryActions } from "./useMemoryActions";

type Draft = Pick<Memory, "id" | "category" | "content" | "source"> & { isNew: boolean };

/** What the coach remembers: see, add, edit, delete, and control suggestions. */
export function MemoryScreen() {
  const memories = useMemories();
  const suggest = useMemorySuggest();
  const { save, remove, removeAll, setSuggest } = useMemoryActions();
  const [draft, setDraft] = useState<Draft | null>(null);
  const list = memories.data ?? [];
  const full = list.length >= MAX_MEMORIES;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h1 className="text-xl font-bold">コーチの記憶</h1>
        <p className="text-muted text-xs leading-relaxed">
          ここにある内容は、相談のたびに AI
          に送られます。保存されるのは、あなたが保存を選んだものだけです。
        </p>
      </div>

      {suggest.data !== undefined && (
        <Toggle
          label="覚えることを自動で提案"
          note="オフにすると、「覚えておいて」と頼んだときだけ候補を出します"
          checked={suggest.data}
          onChange={(v) => void setSuggest(v)}
        />
      )}

      {memories.isError && !memories.data && (
        <p className="text-warn text-sm">記憶を読み込めませんでした</p>
      )}
      {memories.data && list.length === 0 && (
        <div className="surface px-4 py-4">
          <p className="text-muted text-sm leading-relaxed">
            まだありません。目標、弱点、使える器具、避けたい種目などを入れておくと、毎回説明しなくて済みます。
          </p>
        </div>
      )}

      {MEMORY_CATEGORIES.map((c) => {
        const items = list.filter((m) => m.category === c.key);
        if (!items.length) return null;
        return (
          <section key={c.key} className="flex flex-col gap-2">
            <h2 className="text-muted text-xs">{c.label}</h2>
            {items.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setDraft({ ...m, isNew: false })}
                className="surface flex min-h-14 flex-col gap-1 px-4 py-3 text-left active:opacity-90"
              >
                <span className="text-base leading-relaxed">{m.content}</span>
                <span className="text-ghost text-xs">
                  <span className="num">{jstDate(m.updated_at).replaceAll("-", ".")}</span>　
                  {m.source === "coach" ? "相談から" : "自分で追加"}
                </span>
              </button>
            ))}
          </section>
        );
      })}

      {memories.data && (
        <Button
          type="button"
          variant={list.length ? "secondary" : "primary"}
          disabled={full}
          onClick={() =>
            setDraft({
              id: crypto.randomUUID(),
              category: "goal_long",
              content: "",
              source: "user",
              isNew: true,
            })
          }
        >
          <Plus aria-hidden className="size-5" />
          記憶を追加
        </Button>
      )}
      {full && (
        <p className="text-muted text-xs">
          上限の {MAX_MEMORIES} 件です。使わないものを消すと追加できます
        </p>
      )}
      {list.length > 0 && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            if (confirm(`記憶 ${list.length} 件をすべて消します。元に戻せません。よろしいですか？`))
              void removeAll();
          }}
        >
          すべて消す
        </Button>
      )}
      <Link
        href="/coach"
        className="text-muted flex min-h-12 items-center justify-center text-sm underline underline-offset-4"
      >
        AI コーチに戻る
      </Link>

      {draft && (
        <Sheet title={draft.isNew ? "記憶を追加" : "記憶を編集"} onClose={() => setDraft(null)}>
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto pb-4">
            <MemoryFields
              category={draft.category}
              content={draft.content}
              onCategory={(category) => setDraft({ ...draft, category })}
              onContent={(content) => setDraft({ ...draft, content })}
            />
            {draft.category === "pain" && (
              <p className="text-muted text-xs leading-relaxed">
                健康に関する情報です。保存すると、相談のたびに AI に送られます
              </p>
            )}
            <div className="mt-auto flex flex-col gap-2">
              <Button
                type="button"
                disabled={!cleanMemory(draft.content)}
                onClick={() => {
                  const { isNew: _isNew, ...m } = draft;
                  void _isNew;
                  void save({ ...m, content: cleanMemory(m.content) });
                  setDraft(null);
                }}
              >
                保存する
              </Button>
              {!draft.isNew && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    if (!confirm("この記憶を消します。よろしいですか？")) return;
                    void remove(draft.id);
                    setDraft(null);
                  }}
                >
                  この記憶を消す
                </Button>
              )}
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}
