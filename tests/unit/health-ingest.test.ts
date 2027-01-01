import { describe, expect, it } from "vitest";
import {
  hashDeviceKey,
  healthSummary,
  keyFrom,
  looseNumber,
  newDeviceKey,
  parseHealth,
} from "@/lib/health-ingest";

const today = "2027-01-01";

describe("health ingest", () => {
  it("reads numbers the way a shortcut hands them over", () => {
    expect(looseNumber(8432)).toBe(8432);
    expect(looseNumber("8,432")).toBe(8432);
    expect(looseNumber("12,345,678")).toBe(12345678);
    expect(looseNumber("72.4 kg")).toBe(72.4);
    expect(looseNumber("歩数")).toBeNull();
    expect(looseNumber(NaN)).toBeNull();
    expect(looseNumber(true)).toBeNull();
  });

  it("takes one day's values, today when no date is sent", () => {
    expect(
      parseHealth({ steps: "8,432", sleep_hours: 7.25, rhr: "52", weight: "72.44 kg" }, today),
    ).toEqual({
      ok: true,
      date: today,
      values: { steps: 8432, sleep_min: 435, rhr: 52, weight_kg: 72.4 },
      manual: false,
    });
  });

  it("skips empty fields and ignores ones it doesn't know", () => {
    const r = parseHealth(
      { date: "2026/12/31", steps: "", rhr: null, active_energy: 512.6, mood: 5, key: "x" },
      today,
    );
    expect(r).toEqual({
      ok: true,
      date: "2026-12-31",
      values: { active_kcal: 513 },
      manual: false,
    });
  });

  it("refuses everything when one value can't be right", () => {
    expect(parseHealth({ steps: 5000, weight_kg: 7 }, today)).toMatchObject({ ok: false });
    expect(parseHealth({ steps: "たくさん" }, today)).toMatchObject({ ok: false });
    expect(parseHealth({ sleep_hours: 30 }, today)).toMatchObject({ ok: false });
    expect(parseHealth({}, today)).toMatchObject({ ok: false });
    expect(parseHealth([1, 2], today)).toMatchObject({ ok: false });
    expect(parseHealth("steps=1", today)).toMatchObject({ ok: false });
  });

  it("takes only recent days, never a future one", () => {
    expect(parseHealth({ date: "2027-01-02", steps: 1 }, today)).toMatchObject({ ok: false });
    expect(parseHealth({ date: "2026-12-24", steps: 1 }, today)).toMatchObject({ ok: false });
    expect(parseHealth({ date: "2026-12-25", steps: 1 }, today)).toMatchObject({ ok: true });
    expect(parseHealth({ date: "2026-13-40", steps: 1 }, today)).toMatchObject({ ok: false });
    expect(parseHealth({ date: "yesterday", steps: 1 }, today)).toMatchObject({ ok: false });
  });

  it("marks a weight the person typed into the shortcut", () => {
    expect(parseHealth({ weight_kg: 72.4, manual: true }, today)).toMatchObject({ manual: true });
    expect(parseHealth({ weight_kg: 72.4, manual: "true" }, today)).toMatchObject({ manual: true });
    expect(parseHealth({ weight_kg: 72.4, manual: "yes" }, today)).toMatchObject({ manual: false });
  });

  it("says what was taken in, in one line", () => {
    expect(healthSummary({ steps: 8432, sleep_min: 435, weight_kg: 72.4, rhr: 52 })).toBe(
      "歩数 8,432 歩、睡眠 7 時間 15 分、安静時心拍 52 拍/分、体重 72.4 kg",
    );
  });

  it("makes keys that are long, different each time, and stored only as a hash", async () => {
    const a = newDeviceKey();
    const b = newDeviceKey();
    expect(a).toMatch(/^kns_[0-9a-f]{64}$/);
    expect(a).not.toBe(b);
    const hash = await hashDeviceKey(a);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(a.slice(4, 20));
    expect(await hashDeviceKey(a)).toBe(hash);
    // Same digest the database computes: sha256 of the UTF-8 text, as hex.
    expect(await hashDeviceKey("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("finds the key in the header or the body, and only a well-formed one", () => {
    const key = newDeviceKey();
    expect(keyFrom(new Headers({ authorization: `Bearer ${key}` }), null)).toBe(key);
    expect(keyFrom(new Headers({ "x-kensan-key": key }), null)).toBe(key);
    expect(keyFrom(new Headers(), { key })).toBe(key);
    expect(keyFrom(new Headers({ authorization: "Bearer nope" }), { key: 5 })).toBeNull();
    expect(keyFrom(new Headers(), null)).toBeNull();
  });
});
