import { addDaysISO } from "./prep";

/*
 * The year around the contests: stretches of time the person plans as building, holding,
 * cutting, peaking or recovering. A plan only; it changes no target and no setting by itself.
 */

export const PHASE_KINDS = ["bulk", "maintain", "cut", "peak", "recover"] as const;
export type PhaseKind = (typeof PHASE_KINDS)[number];

export const PHASE_LABELS: Record<PhaseKind, string> = {
  bulk: "増量",
  maintain: "維持",
  cut: "減量",
  peak: "仕上げ",
  recover: "回復",
};

export type SeasonPhase = {
  id: string;
  kind: PhaseKind;
  start_date: string;
  end_date: string;
  note: string | null;
};

/** A phase longer than this is two phases. */
export const MAX_PHASE_DAYS = 366;

const isDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;
/** Days in [from, to], both ends counted. */
export const daysInclusive = (from: string, to: string) => dayNumber(to) - dayNumber(from) + 1;

export const isPhaseKind = (v: unknown): v is PhaseKind =>
  typeof v === "string" && (PHASE_KINDS as readonly string[]).includes(v);

/** Why a phase can't be saved next to the others, in words for the person. Null when it can. */
export function phaseProblem(
  phase: Pick<SeasonPhase, "id" | "start_date" | "end_date">,
  others: Pick<SeasonPhase, "id" | "kind" | "start_date" | "end_date">[],
): string | null {
  if (!isDate(phase.start_date) || !isDate(phase.end_date)) return "開始日と終了日を入れてください";
  if (phase.end_date < phase.start_date) return "終了日は開始日より後にしてください";
  if (daysInclusive(phase.start_date, phase.end_date) > MAX_PHASE_DAYS)
    return "1 つの期間は 1 年までです。分けて登録してください";
  const hit = others.find(
    (o) => o.id !== phase.id && o.start_date <= phase.end_date && phase.start_date <= o.end_date,
  );
  return hit
    ? `${PHASE_LABELS[hit.kind]}（${md(hit.start_date)}〜${md(hit.end_date)}）と重なっています`
    : null;
}

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;

export const sortPhases = <T extends { start_date: string }>(phases: T[]): T[] =>
  [...phases].sort((a, b) => a.start_date.localeCompare(b.start_date));

export type SeasonNow<T> = {
  /** The phase today falls in, with the days it has left (today counted). */
  current: (T & { daysLeft: number }) | null;
  /** The first phase that starts after today, with the days until it starts. */
  next: (T & { startsIn: number }) | null;
};

/** Where today sits in the plan. Both null when nothing is planned from today on. */
export function seasonNow<T extends Pick<SeasonPhase, "start_date" | "end_date">>(
  phases: T[],
  today: string,
): SeasonNow<T> {
  const sorted = sortPhases(phases);
  const current = sorted.find((p) => p.start_date <= today && today <= p.end_date) ?? null;
  const next = sorted.find((p) => p.start_date > today) ?? null;
  return {
    current: current && { ...current, daysLeft: daysInclusive(today, current.end_date) },
    next: next && { ...next, startsIn: daysInclusive(today, next.start_date) - 1 },
  };
}

export type YearBar<T> = {
  phase: T;
  /** Position in the year, 0–100. */
  left: number;
  width: number;
  /** The phase runs past this year on that side. */
  cutStart: boolean;
  cutEnd: boolean;
};
export type YearMark<C> = { contest: C; left: number };

/** One calendar year as bars and marks, each placed by its share of the year's days. */
export function yearTimeline<
  T extends Pick<SeasonPhase, "start_date" | "end_date">,
  C extends { date: string },
>(phases: T[], contests: C[], year: number) {
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const total = daysInclusive(first, last);
  const at = (date: string) => ((dayNumber(date) - dayNumber(first)) / total) * 100;
  const round = (n: number) => Math.round(n * 100) / 100;

  const bars: YearBar<T>[] = sortPhases(phases)
    .filter((p) => p.start_date <= last && p.end_date >= first)
    .map((p) => {
      const from = p.start_date < first ? first : p.start_date;
      const to = p.end_date > last ? last : p.end_date;
      return {
        phase: p,
        left: round(at(from)),
        width: round((daysInclusive(from, to) / total) * 100),
        cutStart: p.start_date < first,
        cutEnd: p.end_date > last,
      };
    });
  const marks: YearMark<C>[] = [...contests]
    .filter((c) => c.date >= first && c.date <= last)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((c) => ({ contest: c, left: round(at(c.date)) }));
  const months = Array.from({ length: 12 }, (_, m) => ({
    month: m + 1,
    left: round(at(`${year}-${String(m + 1).padStart(2, "0")}-01`)),
  }));
  return {
    bars,
    marks,
    months,
    todayLeft: (today: string) => (today >= first && today <= last ? round(at(today)) : null),
  };
}

/** Days of the year no phase covers, as gaps between phases (for "未設定" on the list). */
export function unplannedDays<T extends Pick<SeasonPhase, "start_date" | "end_date">>(
  phases: T[],
  year: number,
): number {
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  let covered = 0;
  for (const p of phases) {
    if (p.start_date > last || p.end_date < first) continue;
    covered += daysInclusive(
      p.start_date < first ? first : p.start_date,
      p.end_date > last ? last : p.end_date,
    );
  }
  return Math.max(0, daysInclusive(first, last) - covered);
}

/** The day after a phase ends: where the next one would naturally start. */
export const dayAfter = (date: string) => addDaysISO(date, 1);
