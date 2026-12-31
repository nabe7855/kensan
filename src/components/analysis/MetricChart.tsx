"use client";

import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { COLORS } from "@/lib/tokens";
import { useReducedMotion } from "@/lib/useReducedMotion";

export type MetricPoint = { date: string; value: number | null };

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;

/** One value per training day, in the order trained. Days without a value leave a gap. */
export function MetricChart({
  points,
  label,
  unit,
}: {
  points: MetricPoint[];
  label: string;
  unit: string;
}) {
  const reduced = useReducedMotion();
  const values = points.map((p) => p.value).filter((v): v is number => v !== null);
  if (values.length === 0) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.15, hi * 0.02, 1);
  const data = points.map((p, i) => ({ ...p, i }));
  const fmt = (v: number) => `${Number(v.toFixed(1)).toLocaleString("ja-JP")}${unit}`;

  return (
    <div
      role="img"
      aria-label={`${label}の推移。最新 ${fmt(values.at(-1)!)}`}
      className="h-44 w-full touch-pan-y"
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
          <XAxis
            dataKey="i"
            type="number"
            domain={[0, Math.max(1, data.length - 1)]}
            ticks={data.map((d) => d.i)}
            tickFormatter={(i: number) => md(data[i]?.date ?? "")}
            tick={{ fill: COLORS.ghost, fontSize: 10 }}
            tickLine={{ stroke: COLORS.border }}
            axisLine={{ stroke: COLORS.border }}
            minTickGap={24}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={[Math.max(0, Math.floor(lo - pad)), Math.ceil(hi + pad)]}
            tickCount={4}
            allowDecimals={false}
            tick={{ fill: COLORS.ghost, fontSize: 10 }}
            axisLine={{ stroke: COLORS.border }}
            tickLine={false}
            width={44}
          />
          <Tooltip
            cursor={{ stroke: COLORS.border }}
            content={({ active, payload }) => {
              const p = active ? (payload?.[0]?.payload as MetricPoint | undefined) : undefined;
              if (!p || p.value === null) return null;
              return (
                <div className="border-border bg-card rounded-md border px-2 py-1 text-xs">
                  <span className="text-muted">{md(p.date)}</span>{" "}
                  <span className="num text-sm">{fmt(p.value)}</span>
                </div>
              );
            }}
          />
          <Line
            dataKey="value"
            stroke={COLORS.accent}
            strokeWidth={2}
            dot={{ r: 2.5, fill: COLORS.accent, strokeWidth: 0 }}
            activeDot={{ r: 4, fill: COLORS.fg, strokeWidth: 0 }}
            connectNulls={false}
            isAnimationActive={!reduced}
            animationDuration={500}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
