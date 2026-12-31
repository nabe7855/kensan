"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  categoryLabel,
  cleanMemory,
  type Memory,
  type MemoryCandidate,
  type MemoryCategory,
} from "@/lib/ai/memory";
import { MemoryFields } from "./MemoryFields";

/** One suggestion from the coach. Nothing is stored unless 保存する is pressed. */
export function CandidateCard({
  candidate,
  onSave,
  onDrop,
}: {
  candidate: MemoryCandidate;
  onSave: (m: Pick<Memory, "id" | "category" | "content" | "source">) => void;
  onDrop: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [category, setCategory] = useState<MemoryCategory>(candidate.category);
  const [content, setContent] = useState(candidate.content);
  const [agreed, setAgreed] = useState(false);
  const health = candidate.health || category === "pain";
  const text = cleanMemory(content);

  return (
    <section
      aria-label="記憶の候補"
      className="surface border-l-accent flex flex-col gap-3 border-l-2 px-4 py-4"
    >
      <p className="text-muted text-xs">これを覚えておきますか？ まだ保存していません</p>
      {editing ? (
        <MemoryFields
          category={category}
          content={content}
          onCategory={setCategory}
          onContent={setContent}
        />
      ) : (
        <div className="flex flex-col gap-1">
          <p className="text-ghost text-xs">{categoryLabel(category)}</p>
          <p className="text-base leading-relaxed">{content}</p>
        </div>
      )}
      {candidate.replaces && (
        <p className="text-muted text-xs leading-relaxed">
          今の記憶「{candidate.replaces}」と置き換えます
        </p>
      )}
      {health && (
        <label className="flex min-h-12 items-center gap-3 text-xs leading-relaxed">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="accent-accent size-5 shrink-0"
          />
          健康に関する情報です。保存して、今後の相談で AI に送ることに同意します
        </label>
      )}
      <div className="flex gap-2">
        <Button
          type="button"
          className="flex-1"
          disabled={!text || (health && !agreed)}
          onClick={() => onSave({ id: candidate.id, category, content: text, source: "coach" })}
        >
          保存する
        </Button>
        {!editing && (
          <Button type="button" variant="secondary" onClick={() => setEditing(true)}>
            直す
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={onDrop}>
          覚えない
        </Button>
      </div>
    </section>
  );
}
