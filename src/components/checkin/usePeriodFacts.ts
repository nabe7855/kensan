"use client";

import { useMemo } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";
import { buildReportFacts, previousPeriod, type ReportPeriod } from "@/lib/ai/report";
import { addDaysISO } from "@/lib/prep";
import { useCheckins } from "@/lib/queries/checkins";
import { useDailyMacros, useTargets } from "@/lib/queries/nutrition";
import { jstMidnight, useSessions } from "@/lib/queries/training";
import { evaluateSafety } from "@/lib/safety";
import { jstDate } from "@/lib/sessions";
import { weeklyPartSets } from "@/lib/weekly-sets";

/** The safety net looks at the last four weeks. */
const SAFETY_DAYS = 28;

/** Facts for a period, built from the same queries the rest of the app uses. */
export function usePeriodFacts(period: ReportPeriod, today: string) {
  const { prep, trainingPhase, trackLibido } = useAppData();
  const prev = previousPeriod(period);
  const lead = addDaysISO(period.from, -SAFETY_DAYS);
  const since = prev.from < lead ? prev.from : lead;
  // Today is still being recorded, so every part of the report stops at yesterday.
  const lastFull = addDaysISO(today, -1);
  const until = period.to < lastFull ? period.to : lastFull;

  const checkins = useCheckins(since, until);
  const sessions = useSessions(jstMidnight(since), jstMidnight(addDaysISO(until, 1)));
  const macros = useDailyMacros(period.from, until);
  const targets = useTargets();

  const facts = useMemo(() => {
    if (!checkins.data || !sessions.data || !macros.data || !targets.data) return null;
    const workouts = sessions.data
      .map((s) => ({
        date: jstDate(s.started_at),
        hardSets: s.sets.filter((x) => x.set_type !== "warmup" && (x.reps ?? 0) > 0).length,
        joint: s.joint,
        pain_areas: s.pain_areas ?? [],
      }))
      // The query is by timestamp and a cached day can hold more: keep to the same last day.
      .filter((w) => w.date <= until);
    const days = checkins.data.filter((c) => c.date <= until);
    const safety = evaluateSafety({
      checkins: days,
      workouts,
      today: until,
      trackLibido,
      cutting: trainingPhase === "cut",
    });
    const inPeriod = sessions.data.filter((s) => {
      const d = jstDate(s.started_at);
      return d >= period.from && d <= until;
    });
    return buildReportFacts({
      period,
      today,
      phase: trainingPhase,
      prep: prep ? { contestDate: prep.contest_date, weeklyRatePct: prep.weekly_rate_pct } : null,
      checkins: days,
      macros: macros.data,
      targets: targets.data,
      workouts,
      parts: weeklyPartSets(inPeriod),
      safety,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    checkins.data,
    sessions.data,
    macros.data,
    targets.data,
    period.kind,
    period.from,
    period.to,
    today,
    until,
    prep,
    trainingPhase,
    trackLibido,
  ]);

  return {
    facts,
    failed: checkins.isError || sessions.isError || macros.isError || targets.isError,
  };
}
