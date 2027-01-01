"use client";

/* eslint-disable @next/next/no-img-element -- private, short-lived signed URLs */
import { SwitchCamera } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import {
  beepsAt,
  cameraError,
  coverCrop,
  lastOf,
  lastSetup,
  tiltAdvice,
  TIMERS,
} from "@/lib/pose-camera";
import { POSE_GROUPS, type PosePhoto } from "@/lib/poses";
import { useSignedUrls } from "@/lib/queries/photos";
import { playBeep, unlockAudio } from "@/lib/rest-alert";
import { useWakeLock } from "@/lib/useWakeLock";
import { cn } from "@/lib/utils";
import { useTilt } from "./useTilt";

type Facing = "environment" | "user";

const TIPS = [
  ["光をそろえる", "光の向きが変わると、体が同じでも影の出方で違って見えるためです"],
  ["スマホを固定する", "手持ちや立てかけ方の違いで、高さと角度が毎回変わるためです"],
  ["床に立ち位置の印を付ける", "距離が変わると、体の大きさと見え方が変わるためです"],
  ["同じ時間帯に撮る", "食事やトレーニングの前後で、張りの見え方が変わるためです"],
] as const;

/**
 * Takes a posing photo lined up with the last one of the same pose, which is laid over the camera
 * image. Everything runs on the phone; the photo goes to the usual save form.
 */
export function PoseCamera({
  photos,
  initialPose,
  onShot,
  onClose,
}: {
  photos: PosePhoto[];
  initialPose: string;
  onShot: (file: File, pose: string) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [pose, setPose] = useState(initialPose);
  const [facing, setFacing] = useState<Facing>("environment");
  const [opacity, setOpacity] = useState(35);
  const [timer, setTimer] = useState<number>(10);
  const [left, setLeft] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { tilt, needsAsking, ask } = useTilt();
  useWakeLock(true);

  const last = lastOf(photos, pose);
  const urls = useSignedUrls(last ? [last.path] : []);
  const ghost = last ? urls.data?.[last.path] : undefined;
  const setup = lastSetup(photos, pose);
  const presets: readonly string[] = POSE_GROUPS.flatMap((g) => g.poses);
  const own = [...new Set([initialPose, ...photos.map((p) => p.pose)])].filter(
    (p) => !presets.includes(p),
  );

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    setReady(false);
    setError(null);
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("", "NotFoundError");
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1440 } },
        });
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) video.current.srcObject = s;
      } catch (e) {
        if (!cancelled) setError(cameraError((e as { name?: string })?.name ?? ""));
      }
    })();
    // iPhones stop the camera when the app goes to the background, so it is opened again after.
    const onVisible = () => {
      if (document.visibilityState === "hidden") setLeft(null);
      else if (stream?.getTracks().some((t) => t.readyState === "ended")) setAttempt((n) => n + 1);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [facing, attempt]);

  const shoot = useCallback(() => {
    const v = video.current;
    if (!v?.videoWidth) return setError("撮影できませんでした。もう一度お試しください");
    const c = coverCrop(v.videoWidth, v.videoHeight);
    const canvas = document.createElement("canvas");
    canvas.width = c.w;
    canvas.height = c.h;
    canvas.getContext("2d")!.drawImage(v, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);
    canvas.toBlob(
      (blob) =>
        blob
          ? onShot(new File([blob], "pose.jpg", { type: blob.type }), pose)
          : setError("撮影できませんでした。もう一度お試しください"),
      "image/jpeg",
      0.95,
    );
  }, [onShot, pose]);

  // Read through a ref, so a parent render doesn't restart the second being counted.
  const shootNow = useRef(shoot);
  useEffect(() => {
    shootNow.current = shoot;
  }, [shoot]);
  useEffect(() => {
    if (left === null) return;
    if (left === 0) {
      setLeft(null);
      shootNow.current();
      return;
    }
    if (beepsAt(left)) playBeep();
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const advice = tiltAdvice(tilt ?? null);
  const mirrored = facing === "user" && "-scale-x-100";

  return (
    <Sheet title="ガイドつきで撮る" onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-3">
        <label className="surface flex h-12 shrink-0 items-center justify-between gap-3 px-4">
          <span className="text-muted shrink-0 text-xs">ポーズ</span>
          <select
            value={pose}
            disabled={left !== null}
            onChange={(e) => setPose(e.target.value)}
            className="text-fg bg-card h-full min-w-0 flex-1 text-right text-base focus:outline-none"
          >
            {own.length > 0 && (
              <optgroup label="自分のポーズ">
                {own.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </optgroup>
            )}
            {POSE_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.poses.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>

        <div className="bg-card relative mx-auto aspect-[3/4] w-[min(100%,calc((100dvh-17rem)*0.75))] shrink-0 overflow-hidden rounded-md">
          <video
            ref={video}
            autoPlay
            playsInline
            muted
            aria-label="カメラの映像"
            onPlaying={() => setReady(true)}
            className={cn("absolute inset-0 size-full object-cover", mirrored)}
          />
          {ghost && !error && (
            <img
              src={ghost}
              alt={`前回（${last!.taken_on.replaceAll("-", ".")}）の写真`}
              style={{ opacity: opacity / 100 }}
              className={cn(
                "pointer-events-none absolute inset-0 size-full object-cover",
                mirrored,
              )}
            />
          )}
          {!error && (
            <div aria-hidden className="pointer-events-none absolute inset-0">
              <span className="bg-fg/40 absolute inset-y-0 left-1/2 w-px" />
              <span className="bg-fg/25 absolute inset-x-0 top-[8%] h-px" />
              <span className="bg-fg/25 absolute inset-x-0 bottom-[6%] h-px" />
            </div>
          )}
          {error ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6">
              <p className="text-warn text-center text-sm leading-relaxed">{error}</p>
              <Button type="button" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
                もう一度開く
              </Button>
            </div>
          ) : (
            <>
              {needsAsking ? (
                <button
                  type="button"
                  onClick={() => void ask()}
                  className="bg-bg/80 text-fg absolute top-2 left-2 h-12 rounded-md px-3 text-xs"
                >
                  傾きを表示する
                </button>
              ) : (
                tilt !== undefined && (
                  <p
                    className={cn(
                      "bg-bg/80 num absolute top-2 left-2 rounded-md px-3 py-2 text-xs",
                      advice.level ? "text-accent" : "text-fg",
                    )}
                  >
                    {advice.text}
                  </p>
                )
              )}
              <button
                type="button"
                aria-label={facing === "user" ? "外側のカメラに切り替え" : "内側のカメラに切り替え"}
                disabled={left !== null}
                onClick={() => setFacing(facing === "user" ? "environment" : "user")}
                className="bg-bg/80 text-fg absolute top-2 right-2 flex size-12 items-center justify-center rounded-md"
              >
                <SwitchCamera className="size-5" aria-hidden />
              </button>
              {left !== null && (
                <p
                  role="timer"
                  className="num text-fg absolute inset-0 flex items-center justify-center text-[9rem] leading-none"
                >
                  {left}
                </p>
              )}
            </>
          )}
        </div>

        {last ? (
          <label className="flex h-12 shrink-0 items-center gap-3">
            <span className="text-muted shrink-0 text-xs">前回の濃さ</span>
            <input
              type="range"
              min={0}
              max={70}
              step={5}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              className="accent-accent h-12 min-w-0 flex-1"
            />
          </label>
        ) : (
          <p className="text-muted text-xs leading-relaxed">
            このポーズの写真はまだありません。頭の上の線と足元の線の間に全身が入るように撮ると、次回からこの写真が重なって出ます
          </p>
        )}

        {setup && (
          <p className="border-accent border-l-2 pl-3 text-sm leading-relaxed">
            <span className="text-muted block text-xs">前回の撮り方</span>
            {setup}
          </p>
        )}
        <details className="surface px-4">
          <summary className="flex min-h-12 cursor-pointer items-center text-sm">
            同じ条件で撮るコツ
          </summary>
          <ul className="flex flex-col gap-2 pb-4">
            {TIPS.map(([tip, reason]) => (
              <li key={tip} className="text-sm leading-relaxed">
                {tip}
                <span className="text-muted block text-xs">{reason}</span>
              </li>
            ))}
          </ul>
        </details>
      </div>

      <div className="flex shrink-0 gap-2 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div role="group" aria-label="タイマー" className="flex gap-1">
          {TIMERS.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={timer === t}
              disabled={left !== null}
              onClick={() => setTimer(t)}
              className={cn(
                "num h-14 w-12 rounded-md border text-sm",
                timer === t ? "border-accent text-accent" : "border-border text-muted",
              )}
            >
              {t}秒
            </button>
          ))}
        </div>
        <Button
          type="button"
          size="lg"
          variant={left === null ? "primary" : "secondary"}
          disabled={!ready || Boolean(error)}
          className="h-14 flex-1"
          onClick={() => {
            if (left !== null) return setLeft(null);
            // Sound is only allowed after a tap, and the beeps come later.
            unlockAudio();
            setLeft(timer);
          }}
        >
          {left === null ? "撮る" : "やめる"}
        </Button>
      </div>
    </Sheet>
  );
}
