"use client";

import { useCallback, useEffect, useState } from "react";
import { tiltFrom, type Tilt } from "@/lib/pose-camera";

type Ask = { requestPermission?: () => Promise<"granted" | "denied"> };
const SHOW_EVERY_MS = 150;

/** How the phone leans, live. iPhones ask first, and only from a tap, so `ask` is a button there. */
export function useTilt() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  // undefined: no reading yet (or no sensor). null: not held upright.
  const [tilt, setTilt] = useState<Tilt | null | undefined>(undefined);

  useEffect(() => {
    if (typeof DeviceMotionEvent === "undefined") return setAllowed(false);
    setAllowed((DeviceMotionEvent as unknown as Ask).requestPermission ? null : true);
  }, []);

  useEffect(() => {
    if (!allowed) return;
    let smooth: [number, number, number] | null = null;
    let shown = 0;
    const onMotion = (e: DeviceMotionEvent) => {
      const g = e.accelerationIncludingGravity;
      if (!g || g.x === null || g.y === null || g.z === null) return;
      const now: [number, number, number] = [g.x, g.y, g.z];
      smooth = smooth ? (smooth.map((v, i) => v * 0.8 + now[i]! * 0.2) as typeof now) : now;
      if (e.timeStamp - shown < SHOW_EVERY_MS) return;
      shown = e.timeStamp;
      setTilt(tiltFrom(...smooth));
    };
    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, [allowed]);

  const ask = useCallback(async () => {
    const request = (DeviceMotionEvent as unknown as Ask).requestPermission;
    setAllowed((await request?.().catch(() => "denied" as const)) === "granted");
  }, []);

  return { tilt, needsAsking: allowed === null, ask };
}
