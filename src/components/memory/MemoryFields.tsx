"use client";

import { MAX_MEMORY_CHARS, MEMORY_CATEGORIES, type MemoryCategory } from "@/lib/ai/memory";

/** Category and text of one memory. */
export function MemoryFields({
  category,
  content,
  onCategory,
  onContent,
}: {
  category: MemoryCategory;
  content: string;
  onCategory: (c: MemoryCategory) => void;
  onContent: (s: string) => void;
}) {
  return (
    <>
      <label className="flex flex-col gap-1">
        <span className="text-muted text-xs">種類</span>
        <select
          value={category}
          onChange={(e) => onCategory(e.target.value as MemoryCategory)}
          className="bg-bg border-border focus:border-accent h-12 w-full rounded-md border px-3 text-base focus:outline-none"
        >
          {MEMORY_CATEGORIES.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-muted text-xs">内容（{MAX_MEMORY_CHARS} 文字まで）</span>
        <textarea
          rows={3}
          maxLength={MAX_MEMORY_CHARS}
          value={content}
          onChange={(e) => onContent(e.target.value)}
          className="border-border bg-bg text-fg focus:border-accent resize-none rounded-md border px-3 py-3 text-base leading-relaxed focus:outline-none"
        />
      </label>
    </>
  );
}
