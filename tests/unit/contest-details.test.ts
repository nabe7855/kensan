import { describe, expect, it } from "vitest";
import { contestDetails, contestWeight } from "@/lib/contest";

const empty = { goal: "", targetWeight: "", result: "", stageWeight: "", reflection: "" };

describe("contest details", () => {
  it("keeps empty fields as not set, never as zero", () => {
    expect(contestDetails(empty)).toEqual({
      goal: null,
      target_weight_kg: null,
      result: null,
      stage_weight_kg: null,
      reflection: null,
    });
  });

  it("trims the person's words and rounds weights to 0.1 kg", () => {
    expect(
      contestDetails({
        goal: "  予選通過 ",
        targetWeight: "70.04",
        result: "5 位",
        stageWeight: " 70.46 ",
        reflection: "背中\n次は広がり",
      }),
    ).toEqual({
      goal: "予選通過",
      target_weight_kg: 70,
      result: "5 位",
      stage_weight_kg: 70.5,
      reflection: "背中\n次は広がり",
    });
  });

  it("refuses a weight that can't be one, and text over the limit", () => {
    expect(contestWeight("abc")).toBeUndefined();
    expect(contestWeight("7")).toBeUndefined();
    expect(contestWeight("")).toBeNull();
    expect(contestDetails({ ...empty, targetWeight: "700" })).toBeNull();
    expect(contestDetails({ ...empty, result: "x".repeat(101) })).toBeNull();
    expect(contestDetails({ ...empty, reflection: "x".repeat(2000) })).not.toBeNull();
  });
});
