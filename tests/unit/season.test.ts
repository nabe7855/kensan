import { describe, expect, it } from "vitest";
import {
  daysInclusive,
  phaseProblem,
  seasonNow,
  unplannedDays,
  yearTimeline,
  type SeasonPhase,
} from "@/lib/season";

const phase = (id: string, kind: SeasonPhase["kind"], a: string, b: string): SeasonPhase => ({
  id,
  kind,
  start_date: a,
  end_date: b,
  note: null,
});
const plan = [
  phase("bulk", "bulk", "2026-11-01", "2027-02-28"),
  phase("cut", "cut", "2027-03-01", "2027-05-09"),
  phase("peak", "peak", "2027-05-10", "2027-05-16"),
  phase("rec", "recover", "2027-05-17", "2027-06-13"),
];

describe("phaseProblem", () => {
  it("accepts a phase that touches its neighbours without overlapping", () => {
    expect(phaseProblem(phase("new", "maintain", "2027-06-14", "2027-08-31"), plan)).toBeNull();
  });

  it("names the phase it overlaps", () => {
    expect(phaseProblem(phase("new", "maintain", "2027-05-01", "2027-05-12"), plan)).toBe(
      "減量（3/1〜5/9）と重なっています",
    );
  });

  it("does not count a phase as overlapping itself when it is edited", () => {
    expect(phaseProblem(phase("cut", "cut", "2027-03-01", "2027-05-05"), plan)).toBeNull();
  });

  it("refuses dates that are missing, reversed, not real, or too long", () => {
    expect(phaseProblem(phase("x", "cut", "", "2027-05-05"), [])).not.toBeNull();
    expect(phaseProblem(phase("x", "cut", "2027-05-06", "2027-05-05"), [])).not.toBeNull();
    expect(phaseProblem(phase("x", "cut", "2027-02-30", "2027-03-05"), [])).not.toBeNull();
    expect(phaseProblem(phase("x", "cut", "2027-01-01", "2028-06-01"), [])).not.toBeNull();
    expect(phaseProblem(phase("x", "cut", "2027-05-05", "2027-05-05"), [])).toBeNull();
  });
});

describe("seasonNow", () => {
  it("gives the phase today is in and the one after it", () => {
    const now = seasonNow(plan, "2027-05-08");
    expect(now.current).toMatchObject({ id: "cut", daysLeft: 2 });
    expect(now.next).toMatchObject({ id: "peak", startsIn: 2 });
  });

  it("has no current phase in a gap, and nothing once the plan is over", () => {
    expect(seasonNow(plan, "2026-10-20")).toMatchObject({
      current: null,
      next: { id: "bulk", startsIn: 12 },
    });
    expect(seasonNow(plan, "2027-07-01")).toEqual({ current: null, next: null });
    expect(seasonNow([], "2027-07-01")).toEqual({ current: null, next: null });
  });
});

describe("yearTimeline", () => {
  it("clips phases to the year and places contests by date", () => {
    const t = yearTimeline(plan, [{ date: "2027-05-16" }, { date: "2028-05-14" }], 2027);
    expect(t.bars.map((b) => b.phase.id)).toEqual(["bulk", "cut", "peak", "rec"]);
    expect(t.bars[0]).toMatchObject({ left: 0, cutStart: true, cutEnd: false });
    // Jan 1 – Feb 28 is 59 of 365 days.
    expect(t.bars[0]!.width).toBeCloseTo((59 / 365) * 100, 1);
    expect(t.bars[1]!.left).toBeCloseTo(t.bars[0]!.width, 1);
    expect(t.marks).toHaveLength(1);
    expect(t.marks[0]!.left).toBeCloseTo((135 / 365) * 100, 1);
    expect(t.months).toHaveLength(12);
    expect(t.todayLeft("2027-01-01")).toBe(0);
    expect(t.todayLeft("2026-12-31")).toBeNull();
  });

  it("shows only the part of a phase that falls in the year", () => {
    const t = yearTimeline(plan, [], 2026);
    expect(t.bars).toHaveLength(1);
    expect(t.bars[0]).toMatchObject({ cutStart: false, cutEnd: true });
    expect(t.bars[0]!.left + t.bars[0]!.width).toBeCloseTo(100, 1);
  });
});

describe("unplannedDays", () => {
  it("counts the days of the year without a phase", () => {
    expect(daysInclusive("2027-01-01", "2027-12-31")).toBe(365);
    // Planned in 2027: Jan 1 – Jun 13 = 164 days.
    expect(unplannedDays(plan, 2027)).toBe(365 - 164);
    expect(unplannedDays([], 2028)).toBe(366);
  });
});
