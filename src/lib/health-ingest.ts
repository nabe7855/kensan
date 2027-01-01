import { addDaysISO } from "@/lib/prep";

/*
 * Data a phone sends without a browser session: an iPhone Shortcut reads Apple Health and posts
 * one day's values with the person's key. Shortcuts hands numbers over loosely (text, commas,
 * units), so they are read forgivingly here and checked strictly before anything is stored.
 */

export const HEALTH_FIELDS = ["steps", "sleep_min", "active_kcal", "rhr", "weight_kg"] as const;
export type HealthField = (typeof HEALTH_FIELDS)[number];
export type HealthValues = Partial<Record<HealthField, number>>;

export const HEALTH_LABELS: Record<HealthField, string> = {
  steps: "歩数",
  sleep_min: "睡眠",
  active_kcal: "消費カロリー",
  rhr: "安静時心拍",
  weight_kg: "体重",
};

const RANGES: Record<HealthField, [number, number]> = {
  steps: [0, 200_000],
  sleep_min: [0, 1440],
  active_kcal: [0, 20_000],
  rhr: [20, 200],
  weight_kg: [20, 300],
};

/** Other names a shortcut may use for the same thing. */
const ALIASES: Record<string, HealthField | "sleep_hours"> = {
  steps: "steps",
  sleep_min: "sleep_min",
  sleep_minutes: "sleep_min",
  sleep_hours: "sleep_hours",
  active_kcal: "active_kcal",
  active_energy: "active_kcal",
  rhr: "rhr",
  resting_hr: "rhr",
  resting_heart_rate: "rhr",
  weight_kg: "weight_kg",
  weight: "weight_kg",
};

/** How far back a day can be sent. Older days are left as they are. */
export const HEALTH_DAYS_BACK = 7;

/** The first number in what was sent: 8432, "8,432", "72.4 kg". Null when there is none. */
export function looseNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const m = /-?\d+(?:\.\d+)?/.exec(v.replace(/(\d),(?=\d{3})/g, "$1").replace(/，/g, ""));
  return m ? Number(m[0]) : null;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export type HealthParse =
  { ok: true; date: string; values: HealthValues; manual: boolean } | { ok: false; error: string };

/** One day's values from a request body. Empty fields are skipped; a wrong one refuses it all. */
export function parseHealth(body: unknown, today: string): HealthParse {
  if (!body || typeof body !== "object" || Array.isArray(body))
    return { ok: false, error: "送る内容は JSON の形にしてください" };
  const input = body as Record<string, unknown>;

  const rawDate = typeof input.date === "string" ? input.date.trim().slice(0, 10) : "";
  const date = rawDate === "" ? today : rawDate.replaceAll("/", "-");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)))
    return { ok: false, error: "日付は 2027-01-31 の形で送ってください" };
  if (date > today || date < addDaysISO(today, -HEALTH_DAYS_BACK))
    return { ok: false, error: `送れるのは今日から ${HEALTH_DAYS_BACK} 日前までです` };

  const values: HealthValues = {};
  for (const [key, raw] of Object.entries(input)) {
    const name = ALIASES[key.toLowerCase()];
    if (!name || raw === null || raw === "") continue;
    const n = looseNumber(raw);
    const field: HealthField = name === "sleep_hours" ? "sleep_min" : name;
    if (n === null) return { ok: false, error: `${HEALTH_LABELS[field]}の数字を読めませんでした` };
    const value =
      name === "sleep_hours" ? Math.round(n * 60) : field === "weight_kg" ? r1(n) : Math.round(n);
    const [min, max] = RANGES[field];
    if (value < min || value > max)
      return { ok: false, error: `${HEALTH_LABELS[field]}の値（${n}）が範囲の外です` };
    values[field] = value;
  }
  if (Object.keys(values).length === 0)
    return { ok: false, error: "記録できる項目がありませんでした" };
  return { ok: true, date, values, manual: input.manual === true || input.manual === "true" };
}

export function sleepLabel(min: number): string {
  return `${Math.floor(min / 60)} 時間 ${min % 60} 分`;
}

/** What was taken in, as one line the shortcut can show. */
export function healthSummary(values: HealthValues): string {
  const part = (f: HealthField, v: number) =>
    f === "sleep_min"
      ? sleepLabel(v)
      : f === "weight_kg"
        ? `${v.toFixed(1)} kg`
        : f === "steps"
          ? `${v.toLocaleString("ja-JP")} 歩`
          : f === "active_kcal"
            ? `${v.toLocaleString("ja-JP")} kcal`
            : `${v} 拍/分`;
  return HEALTH_FIELDS.flatMap((f) =>
    values[f] === undefined ? [] : [`${HEALTH_LABELS[f]} ${part(f, values[f])}`],
  ).join("、");
}

const KEY_PREFIX = "kns_";
const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** A new key for a phone: shown to the person once, and never stored anywhere as it is. */
export function newDeviceKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return KEY_PREFIX + hex(bytes.buffer);
}

/** What is stored for a key, and what the database compares against. */
export async function hashDeviceKey(key: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
}

/** The key from a request: `Authorization: Bearer …`, an `x-kensan-key` header, or the body. */
export function keyFrom(headers: Headers, body: unknown): string | null {
  const auth = headers
    .get("authorization")
    ?.replace(/^Bearer\s+/i, "")
    .trim();
  const inBody =
    body && typeof body === "object" ? (body as Record<string, unknown>).key : undefined;
  const key =
    auth ||
    headers.get("x-kensan-key")?.trim() ||
    (typeof inBody === "string" ? inBody.trim() : "");
  return key && key.startsWith(KEY_PREFIX) && key.length === KEY_PREFIX.length + 64 ? key : null;
}
