import { describe, expect, it } from "vitest";
import { exerciseHistory, setLine, workoutDetail } from "@/lib/ai/records";
import type { Session, SessionSet } from "@/lib/sessions";

let n = 0;
const set = (
  kg: number,
  reps: number,
  at: string,
  extra: Partial<SessionSet> = {},
  equipment = "machine",
): SessionSet => ({
  id: `s${n++}`,
  exercise_id: "press",
  set_no: n,
  set_type: "normal",
  weight_kg: kg,
  reps,
  rir: null,
  is_pr: false,
  done_at: at,
  bodyweight_kg: null,
  load_mode: null,
  exercise: { name_ja: "チェストプレス", muscle_groups: ["chest"], equipment },
  ...extra,
});
const session = (date: string, gym_id: string | null, sets: SessionSet[]): Session => ({
  id: date,
  started_at: `${date}T18:00:00+09:00`,
  ended_at: `${date}T19:00:00+09:00`,
  pump: null,
  soreness: null,
  joint: null,
  load_feel: null,
  pain_areas: [],
  gym_id,
  sets,
});
const at = (date: string, hm: string) => `${date}T${hm}:00+09:00`;
const gymName = (id: string) => ({ a: "本店", b: "出張先" })[id];

describe("exerciseHistory across gyms and ways of writing the weight", () => {
  const sessions = [
    session("2026-11-02", "a", [set(60, 10, at("2026-11-02", "18:10"))]),
    session("2026-11-09", "a", [set(62.5, 10, at("2026-11-09", "18:10"))]),
    session("2026-11-16", "b", [set(90, 10, at("2026-11-16", "18:10"))]),
    session("2026-11-23", "a", [set(65, 10, at("2026-11-23", "18:10"))]),
  ];
  const h = exerciseHistory(sessions, "press", 20, gymName);

  it("summarises only the gym used most recently for a machine", () => {
    expect(h.recorded_as).toBe("本店");
    expect(h.days.map((d) => d.date)).toEqual(["2026-11-02", "2026-11-09", "2026-11-23"]);
    expect(h.change_first_to_last?.top_weight_kg).toBe(5);
    expect(h.analysis.best_e1rm_in_period?.date).toBe("2026-11-23");
  });

  it("lists the other gym without mixing it in", () => {
    expect(h.other_ways_not_included).toEqual([
      { recorded_as: "出張先", sets: 1, last_date: "2026-11-16" },
    ]);
    expect(h.other_ways_note).toContain("比べない");
  });

  it("compares free weights across gyms", () => {
    const free = sessions.map((s) => ({
      ...s,
      sets: s.sets.map((x) => ({ ...x, exercise: { ...x.exercise!, equipment: "barbell" } })),
    }));
    const all = exerciseHistory(free, "press", 20, gymName);
    expect(all.days).toHaveLength(4);
    expect(all.recorded_as).toBeUndefined();
    expect(all.other_ways_not_included).toBeUndefined();
  });

  it("keeps one-hand and both-hands records apart", () => {
    const mixed = [
      session("2026-11-02", null, [
        set(40, 10, at("2026-11-02", "18:10"), { load_mode: "total" }, "dumbbell"),
      ]),
      session("2026-11-09", null, [
        set(22, 10, at("2026-11-09", "18:10"), { load_mode: "per_hand" }, "dumbbell"),
      ]),
    ];
    const m = exerciseHistory(mixed, "press", 20, gymName);
    expect(m.recorded_as).toBe("片手ずつ");
    expect(m.days).toHaveLength(1);
    expect(m.change_first_to_last).toBeNull();
    expect(m.other_ways_not_included?.[0]?.recorded_as).toBe("両手の合計");
  });
});

describe("set and workout lines", () => {
  it("says how the weight was written", () => {
    expect(setLine(set(22, 10, null as never, { load_mode: "per_hand" }), null)).toBe(
      "22kg×10 (片手ずつの重さ)",
    );
  });
  it("shows the help of an assisted bodyweight set", () => {
    expect(setLine(set(55, 8, null as never, { bodyweight_kg: 70 }), null)).toBe(
      "55kg×8 (体重70kg−補助15kg)",
    );
  });
  it("keeps weighted bodyweight sets as before", () => {
    expect(setLine(set(80, 8, null as never, { bodyweight_kg: 70 }), null)).toBe(
      "80kg×8 (体重70kg込み)",
    );
  });
  it("names the gym of a workout, or null", () => {
    const s = session("2026-11-02", "a", [set(60, 10, at("2026-11-02", "18:10"))]);
    expect(workoutDetail(s, gymName).gym).toBe("本店");
    expect(workoutDetail({ ...s, gym_id: null }, gymName).gym).toBeNull();
  });
});
