"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { todayISO } from "@/lib/prep";
import { cn } from "@/lib/utils";
import type { SaveOutcome } from "./useProposals";

const WEEKDAYS = "日月火水木金土";
export const dayLabel = (date: string) => {
  const today = todayISO();
  const md = `${Number(date.slice(5, 7))}/${Number(date.slice(8))}（${WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]}）`;
  return date === today ? `今日 ${md}` : md;
};

const OUTCOME: Record<SaveOutcome, string> = {
  confirmed: "保存しました。保存された内容を読み直して、確認できています",
  queued: "この端末に保存しました。通信が戻ると送信されます",
  unconfirmed: "保存の確認ができませんでした。リンク先の画面で内容を確かめてください",
};

export function Shell({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className="surface border-l-accent flex flex-col gap-3 border-l-2 px-4 py-4"
    >
      <div className="flex flex-col gap-0.5">
        <p className="text-muted text-xs">この内容で記録しますか？ まだ保存していません</p>
        <h2 className="text-base font-bold">{title}</h2>
      </div>
      {children}
    </section>
  );
}

export function Saved({
  outcome,
  href,
  link,
  onClose,
}: {
  outcome: SaveOutcome;
  href: string;
  link: string;
  onClose: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className={cn("text-sm leading-relaxed", outcome === "unconfirmed" && "text-warn")}>
        {OUTCOME[outcome]}
      </p>
      <div className="flex gap-2">
        <Button asChild variant="secondary" className="flex-1">
          <Link href={href}>{link}</Link>
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          閉じる
        </Button>
      </div>
    </div>
  );
}

export const field =
  "border-border bg-bg text-fg num h-12 rounded-md border px-3 text-right text-lg focus:border-accent focus:outline-none [color-scheme:dark]";
