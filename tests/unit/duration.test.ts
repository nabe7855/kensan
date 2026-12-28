import { describe, expect, it } from "vitest";
import { finishTime, workoutDuration } from "@/lib/duration";

const at = (s: string) => `2026-11-${s}:00+09:00`;

describe("workoutDuration", () => {
  it("counts start to finish for a normal workout", () => {
    expect(
      workoutDuration(at("20T18:00"), at("20T19:12"), [at("20T18:10"), at("20T19:05")]),
    ).toEqual({ minutes: 72, adjusted: false });
  });

  it("leaves out the time a workout was left open (the 2055-minute case)", () => {
    expect(
      workoutDuration(at("20T18:00"), at("22T04:15"), [at("20T18:10"), at("20T19:05")]),
    ).toEqual({ minutes: 65, adjusted: true });
  });

  it("leaves out an interruption between sets but keeps a workout crossing midnight", () => {
    expect(
      workoutDuration(at("20T23:30"), at("21T00:40"), [at("20T23:40"), at("21T00:35")]),
    ).toEqual({ minutes: 70, adjusted: false });
    expect(
      workoutDuration(at("20T18:00"), at("21T07:30"), [at("20T18:30"), at("21T07:20")]),
    ).toEqual({ minutes: 40, adjusted: true });
  });

  it("is unknown rather than wrong without anything to go on", () => {
    expect(workoutDuration(at("20T18:00"), null, [])).toBeNull();
    expect(workoutDuration(at("20T18:00"), at("22T04:15"), [null])).toBeNull();
    expect(workoutDuration(at("20T18:00"), at("20T19:00"), [null])?.minutes).toBe(60);
  });
});

describe("finishTime", () => {
  it("uses the last set when finishing was forgotten", () => {
    const done = [at("20T18:10"), at("20T19:05"), null];
    expect(finishTime(done, new Date(at("20T19:20")))).toEqual(new Date(at("20T19:20")));
    expect(finishTime(done, new Date(at("22T04:15")))).toEqual(new Date(at("20T19:05")));
    expect(finishTime([null], new Date(at("20T19:20")))).toEqual(new Date(at("20T19:20")));
  });
});
