/*
 * The camera that lines a new posing photo up with the last one of the same pose. Everything
 * here runs on the phone: nothing is sent anywhere until the photo is saved.
 */

/** Width / height of the frame, the same as the album and compare views show. */
export const FRAME = 3 / 4;

/** The largest centred part of the camera image with the frame's shape: what the preview shows. */
export function coverCrop(width: number, height: number, aspect = FRAME) {
  const w = Math.min(width, height * aspect);
  const h = w / aspect;
  return {
    x: Math.round((width - w) / 2),
    y: Math.round((height - h) / 2),
    w: Math.round(w),
    h: Math.round(h),
  };
}

export type Tilt = { roll: number; pitch: number };

/**
 * How far an upright phone leans, in degrees, from the accelerometer. roll > 0: the right edge is
 * the higher one. pitch > 0: the top leans back, so the rear camera looks down.
 * iPhones report the axes with the opposite sign to Android, so they are read relative to y.
 * Null when the phone lies flat or on its side, where "upright" means nothing.
 */
export function tiltFrom(x: number | null, y: number | null, z: number | null): Tilt | null {
  if (x === null || y === null || z === null) return null;
  const up = Math.abs(y);
  if (up < 3 || up < Math.abs(x)) return null;
  const s = y < 0 ? -1 : 1;
  const deg = (rad: number) => (rad * 180) / Math.PI;
  return { roll: deg(Math.atan2(x * s, up)), pitch: deg(Math.atan2(z * s, Math.hypot(x, y))) };
}

/** Degrees of lean that don't show in a photo. */
export const LEVEL_DEG = 2;

/** What to do with the phone, the larger lean first. */
export function tiltAdvice(tilt: Tilt | null): { level: boolean; text: string } {
  if (!tilt) return { level: false, text: "スマホを縦に立ててください" };
  const roll = Math.round(tilt.roll);
  const pitch = Math.round(tilt.pitch);
  if (Math.abs(roll) <= LEVEL_DEG && Math.abs(pitch) <= LEVEL_DEG)
    return { level: true, text: "まっすぐです" };
  if (Math.abs(roll) >= Math.abs(pitch))
    return { level: false, text: `${roll > 0 ? "左" : "右"}に ${Math.abs(roll)}° 傾いています` };
  return {
    level: false,
    text: `上側が${pitch > 0 ? "後ろ" : "前"}に ${Math.abs(pitch)}° 倒れています`,
  };
}

/** Seconds to get into position. */
export const TIMERS = [3, 10, 20] as const;

/** Beep through the last seconds, for someone who can't see the screen. */
export const beepsAt = (left: number) => left > 0 && left <= 3;

/** The pose to open the camera with: the one being looked at, else the last one taken. */
export function startPose(filter: string | null, photos: { pose: string }[]): string {
  return filter ?? photos[0]?.pose ?? "フロント";
}

/** The newest photo of a pose, to line up with. `photos` is newest first. */
export const lastOf = <T extends { pose: string }>(photos: T[], pose: string): T | null =>
  photos.find((p) => p.pose === pose) ?? null;

/** How the last photos were taken: this pose's own note, else the newest one of any pose. */
export const lastSetup = (photos: { pose: string; setup: string | null }[], pose: string) =>
  photos.find((p) => p.pose === pose && p.setup)?.setup ??
  photos.find((p) => p.setup)?.setup ??
  null;

export function cameraError(name: string): string {
  if (name === "NotAllowedError" || name === "SecurityError")
    return "カメラの使用が許可されていません。端末の設定で、このアプリ（またはブラウザ）のカメラを許可してください";
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return "使えるカメラが見つかりませんでした";
  return "カメラを開けませんでした。ほかのアプリがカメラを使っていないか確かめてください";
}
