/** A pause this long between two sets is an interruption (overnight, forgotten), not rest. */
export const BREAK_MIN = 180;
/** A finish tap this long after the last set was forgotten, not part of the workout. */
export const FORGOTTEN_FINISH_MIN = 60;

const MIN = 60_000;
const time = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : null;
};

export type WorkoutDuration = {
  minutes: number;
  /** Time was left out, so the screen should say so. */
  adjusted: boolean;
};

/**
 * Training time from the start, each completed set and the finish. Long pauses are left out, so
 * a workout left open overnight doesn't count the night. Stored times are never changed.
 */
export function workoutDuration(
  startedAt: string,
  endedAt: string | null,
  doneAts: (string | null)[],
): WorkoutDuration | null {
  const start = time(startedAt);
  if (start === null) return null;
  const sets = doneAts
    .map(time)
    .filter((t): t is number => t !== null && t >= start)
    .sort((a, b) => a - b);
  const end = time(endedAt);

  if (sets.length === 0) {
    if (end === null || end < start) return null;
    // Nothing to check the finish against: too long to be one workout means unknown.
    if (end - start > BREAK_MIN * MIN) return null;
    return { minutes: Math.max(1, Math.round((end - start) / MIN)), adjusted: false };
  }

  let total = 0;
  let adjusted = false;
  let prev = start;
  for (const t of sets) {
    if (t - prev <= BREAK_MIN * MIN) total += t - prev;
    else adjusted = true;
    prev = t;
  }
  if (end !== null && end > prev) {
    if (end - prev <= FORGOTTEN_FINISH_MIN * MIN) total += end - prev;
    else adjusted = true;
  }
  return { minutes: Math.max(1, Math.round(total / MIN)), adjusted };
}

/** When to record a workout as finished: now, or the last set if finishing was forgotten. */
export function finishTime(doneAts: (string | null)[], now: Date): Date {
  const last = Math.max(...doneAts.map((d) => time(d) ?? -Infinity));
  if (!Number.isFinite(last)) return now;
  return now.getTime() - last > FORGOTTEN_FINISH_MIN * MIN ? new Date(last) : now;
}
