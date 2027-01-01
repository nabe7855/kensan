import { describe, expect, it } from "vitest";
import {
  conditionNote,
  inOrder,
  isMinor,
  plainSentence,
  poseResult,
  type PoseReading,
} from "@/lib/ai/pose-compare";

const reading = (over: Partial<PoseReading> = {}): PoseReading => ({
  comparable: true,
  conditions: { lighting: "similar", framing: "similar", stance: "similar" },
  areas: [{ area: "shoulders", change: "fuller", seen: "肩の横の丸みが大きく写っています" }],
  tips: [],
  ...over,
});

describe("pose comparison", () => {
  it("lets through what is seen, and nothing measured or judged", () => {
    expect(plainSentence(" 太ももの外側の線が見えます ")).toBe("太ももの外側の線が見えます");
    for (const bad of [
      "体脂肪が落ちています",
      "腹まわりが3cm細く見えます",
      "８点の仕上がりです",
      "痩せて見えます",
      "とても美しい体です",
      "減量を続けましょう",
      "",
      "あ".repeat(121),
    ])
      expect(plainSentence(bad)).toBeNull();
  });

  it("keeps the change when only its sentence can't be shown", () => {
    const r = poseResult(
      reading({ areas: [{ area: "midsection", change: "clearer", seen: "体脂肪率は10%です" }] }),
    );
    expect(r?.areas).toEqual([{ area: "midsection", change: "clearer", seen: null }]);
  });

  it("lists each area once and at most two tips, each with its reason", () => {
    const tip = { tip: "同じ場所で撮る", reason: "光がそろうと見比べやすいためです" };
    const r = poseResult(
      reading({
        areas: [
          { area: "back", change: "same", seen: "広がりは同じに見えます" },
          { area: "back", change: "fuller", seen: "広がっています" },
        ],
        tips: [{ tip: "胸を張る", reason: "" }, tip, tip, tip],
      }),
    );
    expect(r?.areas).toHaveLength(1);
    expect(r?.areas[0]?.change).toBe("same");
    expect(r?.tips).toEqual([tip, tip]);
  });

  it("gives nothing when the photos can't be compared", () => {
    expect(poseResult(reading({ comparable: false }))).toBeNull();
    expect(poseResult(reading({ areas: [] }))).toBeNull();
  });

  it("says first when the way the photos were taken differs", () => {
    const r = poseResult(
      reading({ conditions: { lighting: "different", framing: "unclear", stance: "similar" } }),
    )!;
    expect(r).toMatchObject({ differing: ["lighting"], unclear: ["framing"] });
    expect(conditionNote(r)).toContain("光の当たり方が 2 枚で違います");
    expect(conditionNote({ differing: [], unclear: ["framing"] })).toContain("判断できません");
    expect(conditionNote({ differing: [], unclear: [] })).toContain("そろっています");
  });

  it("puts the earlier photo first, by when it was added on the same day", () => {
    const a = { id: "a", pose: "バック", taken_on: "2026-12-01", created_at: "2026-12-30T00:00" };
    const b = { id: "b", pose: "バック", taken_on: "2026-12-20", created_at: "2026-12-20T00:00" };
    const c = { ...a, id: "c", created_at: "2026-12-30T09:00" };
    expect(inOrder(b, a).map((p) => p.id)).toEqual(["a", "b"]);
    expect(inOrder(c, a).map((p) => p.id)).toEqual(["a", "c"]);
    // b's date was edited to match a's: it was added first, so it comes first whichever way round.
    const edited = { ...b, taken_on: a.taken_on };
    expect(inOrder(a, edited).map((p) => p.id)).toEqual(["b", "a"]);
    expect(inOrder(edited, a).map((p) => p.id)).toEqual(["b", "a"]);
  });

  it("counts someone as under 18 through the year they turn 18", () => {
    expect(isMinor(2009, "2027-01-01")).toBe(true);
    expect(isMinor(2008, "2027-01-01")).toBe(false);
    expect(isMinor(null, "2027-01-01")).toBe(false);
  });
});
