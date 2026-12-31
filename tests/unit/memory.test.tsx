import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CandidateCard } from "@/components/memory/CandidateCard";
import {
  MAX_MEMORIES,
  memoryNote,
  memorySuggestions,
  MEMORY_TOOL,
  type Memory,
  type MemoryCandidate,
} from "@/lib/ai/memory";

const memory = (id: string, content: string, over: Partial<Memory> = {}): Memory => ({
  id,
  category: "goal_long",
  content,
  source: "user",
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  ...over,
});
const input = (content: string, over = {}) => ({
  category: "weakness",
  content,
  about_health: false,
  user_asked: false,
  ...over,
});
const start = (memories: Memory[] = [], suggest = true) => {
  let n = 0;
  return memorySuggestions({ memories, suggest, newId: () => `new${n++}` });
};

describe("memory suggestions", () => {
  it("collects a candidate and says it isn't saved", () => {
    const s = start();
    const r = s.run(input("背中の厚みが\n 弱点"));
    expect(r).toMatchObject({ isError: false, source: null });
    expect(r.content).toContain("まだ保存されていません");
    expect(s.candidates).toEqual([
      {
        id: "new0",
        category: "weakness",
        content: "背中の厚みが 弱点",
        health: false,
        replaces: null,
      },
    ]);
  });

  it("keeps quiet when suggestions are off, unless asked to remember", () => {
    const s = start([], false);
    expect(s.run(input("肩を優先したい")).isError).toBe(true);
    expect(s.candidates).toHaveLength(0);
    expect(s.run(input("肩を優先したい", { user_asked: true })).isError).toBe(false);
  });

  it("marks pain as health information even when the AI doesn't", () => {
    const s = start();
    s.run(input("右肩に痛みが出やすい", { category: "pain" }));
    s.run(input("持病がある", { category: "life", about_health: true }));
    expect(s.candidates.map((c) => c.health)).toEqual([true, true]);
  });

  it("replaces by number and refuses unknown numbers and duplicates", () => {
    const s = start([memory("a", "全日本出場"), memory("b", "体重 70kg")]);
    expect(s.run(input("全日本優勝", { replaces: 3 })).isError).toBe(true);
    expect(s.run(input("全日本出場 ")).isError).toBe(true);
    expect(s.run(input("全日本優勝", { replaces: 1 })).isError).toBe(false);
    expect(s.candidates[0]).toMatchObject({ id: "a", replaces: "全日本出場" });
    expect(s.run(input("世界大会", { replaces: 1 })).isError).toBe(true);
  });

  it("limits how many, how long and what kind", () => {
    const s = start();
    for (const c of ["一", "二", "三", "四"]) s.run(input(c));
    expect(s.candidates).toHaveLength(3);
    expect(start().run(input("あ".repeat(201))).isError).toBe(true);
    expect(start().run(input("x", { category: "secret" })).isError).toBe(true);
    const full = start(Array.from({ length: MAX_MEMORIES }, (_, i) => memory(`${i}`, `m${i}`)));
    expect(full.run(input("新しいこと")).isError).toBe(true);
    expect(full.run(input("新しいこと", { replaces: 1 })).isError).toBe(false);
  });

  it("has a schema the API accepts", () => {
    expect(MEMORY_TOOL.input_schema).toMatchObject({ type: "object" });
    expect(MEMORY_TOOL.input_schema).not.toHaveProperty("$schema");
  });
});

describe("memory in the prompt", () => {
  it("numbers memories on one line each, with their date", () => {
    const note = memoryNote([memory("a", "全日本\n出場")], true);
    expect(note).toContain("1. [長期の目標] 全日本 出場（2026-12-01）");
    expect(note).toContain("オン");
  });

  it("tells unread apart from none", () => {
    expect(memoryNote(null, false)).toContain("失敗");
    expect(memoryNote([], false)).toContain("まだない");
  });
});

describe("CandidateCard", () => {
  const show = (over: Partial<MemoryCandidate> = {}) => {
    const onSave = vi.fn();
    const onDrop = vi.fn();
    const { unmount } = render(
      <CandidateCard
        candidate={{
          id: "a",
          category: "weakness",
          content: "背中が弱点",
          health: false,
          replaces: null,
          ...over,
        }}
        onSave={onSave}
        onDrop={onDrop}
      />,
    );
    return { onSave, onDrop, unmount };
  };
  const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

  it("saves only on 保存する, with the person's edits", () => {
    const { onSave, onDrop, unmount } = show();
    fireEvent.click(button("直す"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: " 背中の広がりが弱点 " } });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(button("保存する"));
    expect(onSave).toHaveBeenCalledWith({
      id: "a",
      category: "weakness",
      content: "背中の広がりが弱点",
      source: "coach",
    });
    expect(onDrop).not.toHaveBeenCalled();
    unmount();
  });

  it("needs consent before saving health information", () => {
    const { onSave, unmount } = show({ category: "pain", content: "右肩が痛い", health: true });
    expect(button("保存する").disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(button("保存する"));
    expect(onSave).toHaveBeenCalledTimes(1);
    unmount();
  });
});
