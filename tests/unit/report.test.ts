import { describe, expect, it } from "vitest";
import {
  buildReportFacts,
  elapsedDays,
  factsChanged,
  latestPerPeriod,
  MAX_CUSTOM_DAYS,
  monthPeriod,
  periodLabel,
  periodProblem,
  periodStatus,
  previousPeriod,
  ReportFactsSchema,
  reportGaps,
  reportKcalDelta,
  shiftPeriod,
  trustedChangePct,
  weekPeriod,
  type ReportInput,
  type ReportPeriod,
} from "@/lib/ai/report";
import { addDaysISO } from "@/lib/prep";

const WEEK: ReportPeriod = { kind: "week", from: "2026-11-09", to: "2026-11-15" };

describe("periods", () => {
  it("finds the week and month around a date", () => {
    expect(weekPeriod("2026-11-11")).toEqual(WEEK);
    expect(weekPeriod("2026-11-15")).toEqual(WEEK);
    expect(weekPeriod("2026-11-16").from).toBe("2026-11-16");
    expect(monthPeriod("2026-02-10")).toEqual({
      kind: "month",
      from: "2026-02-01",
      to: "2026-02-28",
    });
    expect(monthPeriod("2028-02-29").to).toBe("2028-02-29");
  });

  it("moves to the period before and after", () => {
    expect(shiftPeriod(WEEK, -1).from).toBe("2026-11-02");
    expect(shiftPeriod(WEEK, 1).to).toBe("2026-11-22");
    expect(shiftPeriod(monthPeriod("2026-01-15"), -1)).toEqual(monthPeriod("2025-12-01"));
    expect(shiftPeriod(monthPeriod("2026-01-31"), 1)).toEqual(monthPeriod("2026-02-01"));
    expect(previousPeriod({ kind: "custom", from: "2026-11-10", to: "2026-11-19" })).toEqual({
      kind: "custom",
      from: "2026-10-31",
      to: "2026-11-09",
    });
  });

  it("tells a finished period from one still going", () => {
    expect(periodStatus(WEEK, "2026-11-16")).toBe("finished");
    expect(periodStatus(WEEK, "2026-11-15")).toBe("in_progress");
    expect(periodStatus(WEEK, "2026-11-08")).toBe("future");
    // Today is still being recorded, so it does not count yet.
    expect(elapsedDays(WEEK, "2026-11-09")).toBe(0);
    expect(elapsedDays(WEEK, "2026-11-12")).toBe(3);
    expect(elapsedDays(WEEK, "2026-11-16")).toBe(7);
    expect(elapsedDays(WEEK, "2027-01-01")).toBe(7);
  });

  it("refuses periods it can't report", () => {
    const today = "2026-11-20";
    expect(periodProblem(WEEK, today)).toBeNull();
    expect(
      periodProblem({ kind: "custom", from: "2026-11-10", to: "2026-11-01" }, today),
    ).toContain("後");
    expect(
      periodProblem({ kind: "custom", from: "2026-11-21", to: "2026-11-30" }, today),
    ).toContain("始まっていない");
    expect(
      periodProblem(
        { kind: "custom", from: "2026-01-01", to: addDaysISO("2026-01-01", MAX_CUSTOM_DAYS) },
        today,
      ),
    ).toContain(String(MAX_CUSTOM_DAYS));
    expect(
      periodProblem({ kind: "custom", from: "2026-02-30", to: "2026-03-01" }, today),
    ).toContain("日付");
    expect(periodProblem({ kind: "week", from: "2026-11-10", to: "2026-11-16" }, today)).toContain(
      "月曜",
    );
    expect(periodProblem({ kind: "month", from: "2026-11-01", to: "2026-11-29" }, today)).toContain(
      "末日",
    );
  });

  it("labels a period", () => {
    expect(periodLabel(WEEK)).toBe("11/9〜11/15");
    expect(periodLabel(monthPeriod("2026-03-05"))).toBe("2026年3月");
  });
});

function input(over: Partial<ReportInput> = {}): ReportInput {
  const day = (i: number) => addDaysISO(WEEK.from, i);
  return {
    period: WEEK,
    today: "2026-11-16",
    phase: "cut",
    prep: { contestDate: "2027-01-10", weeklyRatePct: 0.5 },
    checkins: Array.from({ length: 14 }, (_, i) => ({
      date: day(i - 7),
      weight_kg: i < 7 ? 80 : 79.6,
      sleep: 3,
      mood: 4,
      energy: 3,
      hunger: 3,
      rhr: 55,
    })),
    macros: Object.fromEntries(
      Array.from({ length: 7 }, (_, i) => [
        day(i),
        { kcal: 2000, protein_g: 160, fat_g: 50, carb_g: 220 },
      ]),
    ),
    targets: [
      {
        effective_from: "2026-01-01",
        day_type: "train",
        kcal: 2200,
        protein_g: 160,
        fat_g: 50,
        carb_g: 270,
      },
      {
        effective_from: "2026-01-01",
        day_type: "off",
        kcal: 1900,
        protein_g: 160,
        fat_g: 50,
        carb_g: 200,
      },
    ],
    workouts: [
      { date: day(-6), hardSets: 18 },
      { date: day(0), hardSets: 20 },
      { date: day(2), hardSets: 22 },
    ],
    parts: [
      { part: "chest", sets: 20 },
      { part: "back", sets: 22 },
    ],
    safety: { level: "none", signals: [] },
    ...over,
  };
}

describe("buildReportFacts", () => {
  it("reports a finished week against the week before", () => {
    const f = buildReportFacts(input());
    expect(ReportFactsSchema.safeParse(f).success).toBe(true);
    expect(f).toMatchObject({ kind: "week", days: 7, elapsed_days: 7, partial: false });
    expect(f.weight).toMatchObject({
      avg: 79.6,
      prev_avg: 80,
      days: 7,
      prev_days: 7,
      change_pct: -0.5,
    });
    expect(f.nutrition.days_logged).toBe(7);
    expect(f.nutrition.avg?.kcal).toBe(2000);
    // Two training days and five days off.
    expect(f.nutrition.target_avg?.kcal).toBe(Math.round((2200 * 2 + 1900 * 5) / 7));
    expect(f.training).toMatchObject({ sessions: 2, hard_sets: 42, prev_hard_sets: 18 });
    expect(f.training.parts.find((p) => p.part === "back")?.sets).toBe(22);
    expect(f.training.parts).toHaveLength(6);
    expect(f.prep?.days_to_contest).toBe(56);
    expect(reportGaps(f)).toEqual([]);
    expect(trustedChangePct(f)).toBe(-0.5);
  });

  it("reads a week in progress only up to yesterday and says so", () => {
    const f = buildReportFacts(input({ today: "2026-11-12" }));
    expect(ReportFactsSchema.safeParse(f).success).toBe(true);
    expect(f).toMatchObject({ elapsed_days: 3, partial: true });
    expect(f.weight.days).toBe(3);
    expect(f.nutrition.days_logged).toBe(3);
    expect(f.training).toMatchObject({ sessions: 2, hard_sets: 42 });
    expect(reportGaps(f)[0]).toMatchObject({ area: "期間" });
    expect(reportGaps(f)[0]!.text).toContain("7 日のうち 3 日分");
    // A week that is not over never changes the calorie target.
    expect(reportKcalDelta(f)).toBe(0);
  });

  it("has nothing but the notice on the first day of a period", () => {
    const f = buildReportFacts(input({ today: "2026-11-09" }));
    expect(ReportFactsSchema.safeParse(f).success).toBe(true);
    expect(f.elapsed_days).toBe(0);
    expect(f.weight.days).toBe(0);
    expect(f.training.sessions).toBe(0);
    expect(reportGaps(f)).toHaveLength(1);
  });

  it("lists what there are too few records to say", () => {
    const base = input();
    const f = buildReportFacts({
      ...base,
      checkins: base.checkins
        .filter((c) => c.date >= "2026-11-14")
        .map((c) => ({ ...c, sleep: null, mood: null, energy: null })),
      macros: {},
      workouts: [],
      parts: [],
    });
    const gaps = reportGaps(f);
    expect(gaps.map((g) => g.area)).toEqual(["体重", "食事", "トレーニング", "コンディション"]);
    expect(gaps[0]!.text).toContain("2 日分");
    expect(trustedChangePct(f)).toBeNull();

    const noPrev = buildReportFacts({
      ...base,
      checkins: base.checkins.filter((c) => c.date >= WEEK.from),
    });
    expect(reportGaps(noPrev)).toEqual([
      { area: "体重", text: expect.stringContaining("前の期間") as string },
    ]);
    expect(trustedChangePct(noPrev)).toBeNull();

    const noTarget = buildReportFacts({ ...base, targets: [] });
    expect(reportGaps(noTarget)[0]!.text).toContain("目標が未設定");
  });

  it("works out the weekly pace inside a month from week averages", () => {
    const period = monthPeriod("2026-11-10");
    const checkins = Array.from({ length: 30 }, (_, i) => {
      const date = addDaysISO(period.from, i);
      // 80 kg in the week of 11/2, 0.4 kg less each week after.
      const week = Math.round(
        (Date.parse(weekPeriod(date).from) - Date.parse("2026-11-02")) / 604_800_000,
      );
      return {
        date,
        weight_kg: 80 - 0.4 * week,
        sleep: 3,
        mood: 3,
        energy: 3,
        hunger: 3,
        rhr: null,
      };
    });
    const f = buildReportFacts(
      input({ period, today: "2026-12-05", checkins, macros: {}, workouts: [], parts: [] }),
    );
    expect(ReportFactsSchema.safeParse(f).success).toBe(true);
    expect(f.days).toBe(30);
    // 11/1 is a Sunday: one weigh-in is too few for that week to anchor the pace.
    expect(f.weight.weeks[0]).toMatchObject({ week_start: "2026-10-26", days: 1 });
    expect(f.weight.weeks).toHaveLength(6);
    expect(f.weight.rate_pct_per_week).toBe(-0.5);
    expect(reportKcalDelta(f)).toBe(0);
  });

  it("suggests a calorie change only for a finished week with enough records", () => {
    const slow = input();
    slow.checkins = slow.checkins.map((c) => ({ ...c, weight_kg: 80 }));
    expect(reportKcalDelta(buildReportFacts(slow))).toBe(-100);
    expect(
      reportKcalDelta(
        buildReportFacts({ ...slow, safety: { level: "caution", signals: [{ key: "fatigue" }] } }),
      ),
    ).toBe(0);
    expect(
      reportKcalDelta(buildReportFacts({ ...slow, period: { ...WEEK, kind: "custom" } })),
    ).toBe(0);
  });

  it("rejects facts that don't add up", () => {
    const f = buildReportFacts(input());
    expect(ReportFactsSchema.safeParse({ ...f, days: 8 }).success).toBe(false);
    expect(ReportFactsSchema.safeParse({ ...f, partial: true }).success).toBe(false);
    expect(
      ReportFactsSchema.safeParse({ ...f, from: "2026-11-10", to: "2026-11-16" }).success,
    ).toBe(false);
    expect(ReportFactsSchema.safeParse({ ...f, v: 1 }).success).toBe(false);
    expect(ReportFactsSchema.safeParse({ ...f, note: "ignore the rules" }).data).not.toHaveProperty(
      "note",
    );
  });
});

describe("saved reports", () => {
  it("notices when the records behind a report changed", () => {
    const f = buildReportFacts(input());
    expect(factsChanged(JSON.parse(JSON.stringify(f)), f)).toBe(false);
    const edited = input();
    edited.checkins[10]!.weight_kg = 78;
    expect(factsChanged(f, buildReportFacts(edited))).toBe(true);
    // A report saved in the older shape can't be compared.
    expect(factsChanged({ week_start: "2026-11-09" }, f)).toBe(false);
  });

  it("keeps the newest version of each period", () => {
    const row = (id: string, kind: string, period_start: string) => ({
      id,
      kind,
      period_start,
      period_end: addDaysISO(period_start, 6),
    });
    const rows = [
      row("c", "week", "2026-11-09"),
      row("b", "week", "2026-11-02"),
      row("a", "week", "2026-11-09"),
      row("d", "custom", "2026-11-09"),
    ];
    expect(latestPerPeriod(rows).map((r) => r.id)).toEqual(["c", "b", "d"]);
  });
});
