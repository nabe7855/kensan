import { describe, expect, it } from "vitest";
import {
  assignmentOf,
  detailSets,
  DETAIL_MUSCLES,
  groupsOf,
  targetRange,
  validRange,
} from "@/lib/muscle-detail";
import { BODY_PARTS, type Session, type SessionSet } from "@/lib/sessions";

type Ex = NonNullable<SessionSet["exercise"]>;
const incline: Ex = {
  name_ja: "インクラインベンチプレス",
  muscle_groups: ["chest", "shoulders", "triceps"],
  prime_muscles: ["chest_upper"],
  assist_muscles: ["delt_front", "triceps"],
};
const myChest: Ex = { name_ja: "謎の胸マシン", muscle_groups: ["chest", "triceps"] };
const curl: Ex = { name_ja: "マイカール", muscle_groups: ["biceps", "forearms"] };
const none: Ex = { name_ja: "部位なし", muscle_groups: [] };

let n = 0;
const set = (id: string, exercise: Ex, reps: number | null = 8, type = "normal"): SessionSet => ({
  id: `s${n++}`,
  exercise_id: id,
  set_no: n,
  set_type: type,
  weight_kg: 50,
  reps,
  rir: null,
  is_pr: false,
  done_at: null,
  bodyweight_kg: null,
  exercise,
});
const session = (date: string, sets: SessionSet[]): Session => ({
  id: date,
  started_at: `${date}T18:00:00+09:00`,
  ended_at: null,
  pump: null,
  soreness: null,
  joint: null,
  load_feel: null,
  sets,
});

describe("where an exercise's sets count", () => {
  it("uses the detailed assignment when there is one", () => {
    expect(assignmentOf(incline)).toEqual({
      prime: ["chest_upper"],
      assist: ["delt_front", "triceps"],
      unset: null,
    });
  });

  it("carries over groups that are a single muscle and leaves the rest unset", () => {
    expect(assignmentOf(curl)).toEqual({ prime: ["biceps"], assist: ["forearms"], unset: null });
    expect(assignmentOf(myChest)).toEqual({ prime: [], assist: ["triceps"], unset: "chest" });
    expect(assignmentOf(none)).toEqual({ prime: [], assist: [], unset: null });
    expect(assignmentOf(null)).toEqual({ prime: [], assist: [], unset: null });
  });

  it("ignores unknown keys and never counts a muscle as both prime and assist", () => {
    expect(
      assignmentOf({
        muscle_groups: [],
        prime_muscles: ["lats", "wings"],
        assist_muscles: ["lats", "biceps"],
      }),
    ).toEqual({ prime: ["lats"], assist: ["biceps"], unset: null });
  });

  it("gives the 12 groups an assignment implies, prime first", () => {
    expect(groupsOf(["delt_rear"], ["traps", "delt_mid", "lats"])).toEqual([
      "shoulders",
      "traps",
      "back",
    ]);
  });

  it("puts every detailed muscle in a body part and a known group", () => {
    const groups = BODY_PARTS.flatMap((p) => p.groups as readonly string[]);
    for (const m of DETAIL_MUSCLES) {
      expect(groups, m.key).toContain(m.group);
      expect(BODY_PARTS.find((p) => p.key === m.part)!.groups, m.key).toContain(m.group);
    }
  });
});

describe("sets per detailed muscle", () => {
  const week = detailSets([
    session("2026-11-23", [
      set("incline", incline),
      set("incline", incline),
      set("incline", incline, 10, "warmup"),
      set("incline", incline, null),
      set("mine", myChest),
    ]),
    session("2026-11-25", [set("incline", incline), set("curl", curl), set("none", none)]),
  ]);
  const of = (key: string) => week.muscles.find((m) => m.muscle === key)!;

  it("counts prime and assist sets apart, without warm-ups or sets missing reps", () => {
    expect(of("chest_upper")).toMatchObject({ prime: 3, assist: 0, days: 2 });
    expect(of("delt_front")).toMatchObject({ prime: 0, assist: 3, days: 0 });
    // 3 from the incline press + 1 from the chest machine whose prime mover is unset
    expect(of("triceps")).toMatchObject({ prime: 0, assist: 4 });
    expect(of("biceps")).toMatchObject({ prime: 1, assist: 0, days: 1 });
    expect(of("chest_mid")).toMatchObject({ prime: 0, assist: 0, days: 0 });
  });

  it("lists sets whose prime mover has no detail instead of guessing", () => {
    expect(week.unset).toEqual([
      { exerciseId: "mine", name: "謎の胸マシン", part: "chest", sets: 1 },
      { exerciseId: "none", name: "部位なし", part: null, sets: 1 },
    ]);
  });

  it("returns every muscle, also with nothing recorded", () => {
    expect(detailSets([]).muscles).toHaveLength(DETAIL_MUSCLES.length);
    expect(detailSets([]).unset).toEqual([]);
  });
});

describe("own ranges", () => {
  const targets = [{ key: "delt_mid", min_sets: 8, max_sets: 14 }];

  it("is null until the person sets one", () => {
    expect(targetRange(targets, "delt_mid")).toEqual([8, 14]);
    expect(targetRange(targets, "delt_rear")).toBeNull();
  });

  it("accepts whole sets with 0 ≤ min ≤ max ≤ 40 and max above 0", () => {
    expect(validRange(0, 6)).toBe(true);
    expect(validRange(10, 10)).toBe(true);
    expect(validRange(0, 0)).toBe(false);
    expect(validRange(12, 8)).toBe(false);
    expect(validRange(1.5, 8)).toBe(false);
    expect(validRange(10, 41)).toBe(false);
  });
});
