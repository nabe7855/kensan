import { describe, expect, it } from "vitest";
import {
  assistKg,
  comparable,
  contextGroups,
  contextLabel,
  contextOf,
  gymSpecific,
  lastMode,
  loadModeLabel,
} from "@/lib/load-context";

const set = (
  gym_id: string | null,
  load_mode: string | null,
  done_at = "2026-12-01T10:00:00Z",
) => ({
  gym_id,
  load_mode,
  done_at,
});

describe("gymSpecific", () => {
  it("is true only for machines and cables", () => {
    expect(gymSpecific("machine")).toBe(true);
    expect(gymSpecific("cable")).toBe(true);
    expect(gymSpecific("barbell")).toBe(false);
    expect(gymSpecific("dumbbell")).toBe(false);
    expect(gymSpecific(null)).toBe(false);
  });
});

describe("contextOf", () => {
  it("ignores the gym for free weights", () => {
    expect(contextOf(set("g1", "per_hand"), "dumbbell")).toEqual({ gymId: null, mode: "per_hand" });
  });
  it("keeps the gym for machines", () => {
    expect(contextOf(set("g1", null), "machine")).toEqual({ gymId: "g1", mode: null });
  });
  it("treats an unknown mode as unset", () => {
    expect(contextOf(set(null, "both"), "barbell").mode).toBeNull();
  });
});

describe("comparable", () => {
  const sets = [set("g1", null), set("g2", null), set(null, null), set("g1", "per_hand")];
  it("keeps machine sets from the same gym only", () => {
    expect(comparable(sets, { gymId: "g1", mode: null }, "machine")).toEqual([sets[0]]);
  });
  it("keeps records without a gym apart from a named gym", () => {
    expect(comparable(sets, { gymId: null, mode: null }, "machine")).toEqual([sets[2]]);
  });
  it("compares free weights across gyms but not across modes", () => {
    expect(comparable(sets, { gymId: "g2", mode: null }, "barbell")).toHaveLength(3);
    expect(comparable(sets, { gymId: "g2", mode: "per_hand" }, "dumbbell")).toEqual([sets[3]]);
  });
  it("does not mix unset with a chosen mode", () => {
    expect(comparable(sets, { gymId: null, mode: "total" }, "dumbbell")).toEqual([]);
  });
});

describe("contextGroups", () => {
  it("lists each way once, most recent first", () => {
    const groups = contextGroups(
      [
        set("g1", null, "2026-11-01T10:00:00Z"),
        set("g1", null, "2026-11-08T10:00:00Z"),
        set("g2", null, "2026-12-01T10:00:00Z"),
      ],
      "machine",
    );
    expect(groups.map((g) => [g.gymId, g.sets])).toEqual([
      ["g2", 1],
      ["g1", 2],
    ]);
  });
  it("is one group for free weights at several gyms", () => {
    expect(contextGroups([set("g1", null), set("g2", null)], "barbell")).toHaveLength(1);
  });
});

describe("labels", () => {
  const name = (id: string) => (id === "g1" ? "本店" : undefined);
  it("joins gym and mode", () => {
    expect(contextLabel({ gymId: "g1", mode: "per_hand" }, name)).toBe("本店・片手ずつ");
  });
  it("is empty when nothing was set", () => {
    expect(contextLabel({ gymId: null, mode: null }, name)).toBe("");
  });
  it("names a deleted gym as such", () => {
    expect(contextLabel({ gymId: "gone", mode: null }, name)).toBe("削除したジム");
  });
  it("says unset for no mode", () => {
    expect(loadModeLabel(null)).toBe("未設定");
  });
});

describe("assistKg", () => {
  it("is the help when the load is below body weight", () => {
    expect(assistKg(55, 70)).toBe(15);
  });
  it("is null for plain or weighted bodyweight sets and for ordinary sets", () => {
    expect(assistKg(70, 70)).toBeNull();
    expect(assistKg(80, 70)).toBeNull();
    expect(assistKg(60, null)).toBeNull();
  });
});

describe("lastMode", () => {
  it("takes the mode of the newest set", () => {
    expect(
      lastMode([
        set(null, "total", "2026-11-01T10:00:00Z"),
        set(null, "per_hand", "2026-12-01T10:00:00Z"),
      ]),
    ).toBe("per_hand");
  });
  it("is null with no history", () => {
    expect(lastMode([])).toBeNull();
  });
});
