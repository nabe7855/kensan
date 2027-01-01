import { describe, expect, it } from "vitest";
import {
  beepsAt,
  cameraError,
  coverCrop,
  lastOf,
  lastSetup,
  startPose,
  tiltAdvice,
  tiltFrom,
} from "@/lib/pose-camera";

const G = 9.81;
const rad = (d: number) => (d * Math.PI) / 180;

describe("pose camera", () => {
  it("saves exactly what the 3:4 preview shows", () => {
    expect(coverCrop(1440, 1920)).toEqual({ x: 0, y: 0, w: 1440, h: 1920 });
    expect(coverCrop(1080, 1920)).toEqual({ x: 0, y: 240, w: 1080, h: 1440 });
    expect(coverCrop(1920, 1080)).toEqual({ x: 555, y: 0, w: 810, h: 1080 });
  });

  it("reads the same lean from Android and iPhone, whose axes have opposite signs", () => {
    const x = G * Math.sin(rad(5));
    const y = G * Math.cos(rad(5));
    expect(tiltFrom(x, y, 0)!.roll).toBeCloseTo(5);
    expect(tiltFrom(-x, -y, -0)!.roll).toBeCloseTo(5);
    expect(tiltFrom(0, y, x)!.pitch).toBeCloseTo(5);
    expect(tiltFrom(0, -y, -x)!.pitch).toBeCloseTo(5);
  });

  it("gives no lean for a phone lying flat, on its side, or without a sensor", () => {
    expect(tiltFrom(0, 0.5, G)).toBeNull();
    expect(tiltFrom(G, 1, 0)).toBeNull();
    expect(tiltFrom(null, null, null)).toBeNull();
  });

  it("says which way it leans, the larger lean first", () => {
    expect(tiltAdvice({ roll: 1.4, pitch: -2 })).toEqual({ level: true, text: "まっすぐです" });
    expect(tiltAdvice({ roll: 6, pitch: 3 }).text).toBe("左に 6° 傾いています");
    expect(tiltAdvice({ roll: -6, pitch: 3 }).text).toBe("右に 6° 傾いています");
    expect(tiltAdvice({ roll: 1, pitch: 8 }).text).toBe("上側が後ろに 8° 倒れています");
    expect(tiltAdvice(null).level).toBe(false);
  });

  it("beeps for the last three seconds", () => {
    expect([10, 4, 3, 2, 1, 0].map(beepsAt)).toEqual([false, false, true, true, true, false]);
  });

  it("opens on the pose being looked at and lines up with its newest photo", () => {
    const photos = [
      { id: "c", pose: "バック", setup: null },
      { id: "b", pose: "フロント", setup: "洗面所、3 歩" },
      { id: "a", pose: "バック", setup: "ジム、5 歩" },
    ];
    expect(startPose("フロント", photos)).toBe("フロント");
    expect(startPose(null, photos)).toBe("バック");
    expect(startPose(null, [])).toBe("フロント");
    expect(lastOf(photos, "バック")?.id).toBe("c");
    expect(lastOf(photos, "バキューム")).toBeNull();
    expect(lastSetup(photos, "バック")).toBe("ジム、5 歩");
    expect(lastSetup(photos, "バキューム")).toBe("洗面所、3 歩");
    expect(lastSetup([], "バック")).toBeNull();
  });

  it("explains a refused camera apart from a missing one", () => {
    expect(cameraError("NotAllowedError")).toContain("許可");
    expect(cameraError("NotFoundError")).toContain("見つかりません");
  });
});
