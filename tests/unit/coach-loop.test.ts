import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { MAX_ROUNDS, runCoach, type Usage } from "@/lib/ai/coach-loop";
import { costUsd } from "@/lib/ai/cost";

const usage = { input_tokens: 100, output_tokens: 10 };
const message = (stop: string, content: unknown[]) =>
  ({ stop_reason: stop, content, usage }) as unknown as Anthropic.Message;
const toolUse = (id: string) => ({ type: "tool_use", id, name: "get_meals", input: { from: "x" } });
const say = (text: string) => message("end_turn", [{ type: "text", text }]);
const ok = async () => ({ content: "{}", isError: false, source: "食事 11/25" });
const ask: Anthropic.MessageParam[] = [{ role: "user", content: "q" }];

describe("runCoach", () => {
  it("runs lookups together, returns all results in one turn, and keeps the source once", async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce(message("tool_use", [toolUse("a"), toolUse("b")]))
      .mockResolvedValueOnce(say("答え"));
    const seen: Usage[] = [];
    const r = await runCoach({ create, run: ok, messages: ask, onUsage: (u) => seen.push(u) });
    expect(r).toEqual({ text: "答え", sources: ["食事 11/25"] });
    expect(seen).toHaveLength(2);
    const sent = create.mock.calls[1]![0].messages;
    expect(sent.at(-1).content.map((c: { tool_use_id: string }) => c.tool_use_id)).toEqual([
      "a",
      "b",
    ]);
  });

  it("answers without lookups when none are needed", async () => {
    const run = vi.fn(ok);
    const r = await runCoach({
      create: async () => say("一般論"),
      run,
      messages: ask,
      onUsage() {},
    });
    expect(r).toEqual({ text: "一般論", sources: [] });
    expect(run).not.toHaveBeenCalled();
  });

  it("stops looking things up at the round limit", async () => {
    const create = vi.fn(async (req: { tool_choice?: { type: string } }) =>
      req.tool_choice?.type === "none" ? say("ここまで") : message("tool_use", [toolUse("a")]),
    );
    const r = await runCoach({ create, run: ok, messages: ask, onUsage() {} });
    expect(r?.text).toBe("ここまで");
    expect(create).toHaveBeenCalledTimes(MAX_ROUNDS + 1);
  });

  it("stops at the size and time limits", async () => {
    const make = () =>
      vi.fn(async (req: { tool_choice?: { type: string } }) =>
        req.tool_choice?.type === "none" ? say("終") : message("tool_use", [toolUse("a")]),
      );
    const big = make();
    const run = async () => ({ content: "x".repeat(24_000), isError: false, source: null });
    await runCoach({ create: big, run, messages: ask, onUsage() {} });
    expect(big).toHaveBeenCalledTimes(4);

    const slow = make();
    let clock = 0;
    await runCoach({
      create: slow,
      run: ok,
      messages: ask,
      onUsage() {},
      now: () => (clock += 20_000),
    });
    expect(slow.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it("gives no answer for a refusal or a cut-off reply, but still counts the cost", async () => {
    for (const stop of ["refusal", "max_tokens"]) {
      const seen: Usage[] = [];
      const create = async () => message(stop, [{ type: "text", text: "途中" }]);
      expect(
        await runCoach({ create, run: ok, messages: ask, onUsage: (u) => seen.push(u) }),
      ).toBeNull();
      expect(seen).toHaveLength(1);
    }
  });
});

describe("cache pricing", () => {
  it("bills cache writes at 1.25x and reads at 0.1x of input", () => {
    expect(costUsd("claude-haiku-5-5", 1000, 0, { write: 1000, read: 10_000 })).toBeCloseTo(
      ((1000 + 1250 + 1000) * 0.1) / 1e6,
      10,
    );
  });
});
