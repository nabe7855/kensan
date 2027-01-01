"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";
import { Button } from "@/components/ui/button";
import { hashDeviceKey, newDeviceKey, sleepLabel } from "@/lib/health-ingest";
import { healthKeys, useDeviceKeys, useHealthDays } from "@/lib/queries/health";
import { getSupabase } from "@/lib/supabase/client";

const MAX_KEYS = 3;
const when = (iso: string) =>
  new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      variant="secondary"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
      }}
    >
      {done ? "コピーしました" : label}
    </Button>
  );
}

const STEPS = [
  "iPhone の「ショートカット」アプリを開き、右上の＋で新しいショートカットを作る",
  "「ヘルスケアサンプルを検索」を追加し、種類を「歩数」、開始日を「今日」にする。続けて「統計を計算」を追加し「合計」にする（これが歩数）",
  "同じ要領で、体重（最新の 1 件）、安静時心拍数（最新の 1 件）、アクティブエネルギー（今日の合計）を、使いたいものだけ追加する",
  "「URL の内容を取得」を追加し、URL に下の「送り先」を貼る。方法を「POST」、本文を「JSON」にする",
  "ヘッダに Authorization を追加し、値を「Bearer 」（半角スペースつき）に続けて鍵を貼る",
  "JSON の項目に steps、weight_kg、rhr、active_kcal を追加し、それぞれ手順 2〜3 の結果を入れる。使わない項目は入れない",
  "「結果を表示」を追加して実行する。「受け取りました」と出れば成功。この画面の「届いたデータ」にも出る",
  "「オートメーション」で、毎朝（例：7:00）と夜（例：22:00）にこのショートカットを実行するようにする。「すぐに実行」を選ぶと確認なしで動く",
];

/**
 * Sending Apple Health data from the person's iPhone. A web app can't read Apple Health, so the
 * phone sends it: a Shortcut posts the day's values with a key made here.
 */
export function HealthLink() {
  const { userId } = useAppData();
  const queryClient = useQueryClient();
  const keys = useDeviceKeys();
  const days = useHealthDays();
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endpoint = typeof window === "undefined" ? "" : `${window.location.origin}/api/health`;
  const list = keys.data ?? [];

  async function issue() {
    setBusy(true);
    setError(null);
    try {
      const key = newDeviceKey();
      const { error: failed } = await getSupabase()
        .from("device_keys")
        .insert({
          user_id: userId,
          label: `iPhone ${list.length + 1}`,
          key_hash: await hashDeviceKey(key),
        });
      if (failed) throw failed;
      setFresh(key);
      await queryClient.invalidateQueries({ queryKey: healthKeys.keys });
    } catch {
      setError("鍵を発行できませんでした。通信を確かめて、もう一度お試しください");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string, label: string) {
    if (
      !window.confirm(
        `「${label}」の鍵を取り消します。この鍵を入れたショートカットは送れなくなります。`,
      )
    )
      return;
    const { error: failed } = await getSupabase().from("device_keys").delete().eq("id", id);
    if (failed) return setError("取り消せませんでした。もう一度お試しください");
    await queryClient.invalidateQueries({ queryKey: healthKeys.keys });
  }

  return (
    <div className="flex flex-col gap-5 pb-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-bold">Apple Health 連携</h1>
        <p className="text-muted text-xs leading-relaxed">
          このアプリは Apple Health を直接は読めません（Apple の決まり）。代わりに、iPhone
          の「ショートカット」が歩数などを読み取って、このアプリに送ります。送るのはあなたの iPhone
          で、送る項目もあなたが選びます。
        </p>
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-bold">1. 鍵を発行する</h2>
        <p className="text-muted text-xs leading-relaxed">
          鍵は、送られてきたデータがあなたのものだと確かめるためのものです。発行したときに 1
          回だけ表示されます。人に見せないでください。
        </p>
        {fresh && (
          <div className="surface border-l-accent flex flex-col gap-2 border-l-2 px-4 py-4">
            <p className="text-sm font-bold">この鍵をショートカットに貼ってください</p>
            <p className="num bg-bg border-border rounded-md border px-3 py-2 text-xs break-all">
              {fresh}
            </p>
            <p className="text-warn text-xs leading-relaxed">
              この画面を離れると、もう表示できません。なくしたときは、取り消して発行し直します。
            </p>
            <Copy text={fresh} label="鍵をコピー" />
          </div>
        )}
        {keys.isError && (
          <p className="text-warn text-sm">読み込めませんでした。開き直してください</p>
        )}
        <ul className="flex flex-col gap-1.5">
          {list.map((k) => (
            <li key={k.id} className="surface flex min-h-14 items-center justify-between pl-4">
              <span className="flex flex-col">
                <span className="text-sm">{k.label}</span>
                <span className="num text-ghost text-xs">
                  {k.last_used_at ? `最後に届いた：${when(k.last_used_at)}` : "まだ届いていません"}
                </span>
              </span>
              <button
                type="button"
                aria-label={`${k.label} の鍵を取り消す`}
                onClick={() => void revoke(k.id, k.label)}
                className="text-ghost flex size-12 items-center justify-center"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        {error && <p className="text-warn text-sm">{error}</p>}
        {list.length < MAX_KEYS ? (
          <Button size="lg" disabled={busy || keys.isPending} onClick={() => void issue()}>
            {busy ? "発行中…" : "鍵を発行する"}
          </Button>
        ) : (
          <p className="text-ghost text-xs">鍵は {MAX_KEYS} 個までです</p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-bold">2. ショートカットを作る</h2>
        <div className="surface flex flex-col gap-2 px-4 py-3">
          <p className="text-muted text-xs">送り先</p>
          <p className="num text-xs break-all">{endpoint}</p>
          <Copy text={endpoint} label="送り先をコピー" />
        </div>
        <ol className="flex flex-col gap-2">
          {STEPS.map((s, i) => (
            <li key={s} className="flex gap-3 text-sm leading-relaxed">
              <span className="num text-accent w-5 shrink-0 text-base">{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
        <p className="text-ghost text-xs leading-relaxed">
          送れる項目：steps（歩数）、sleep_hours（睡眠・時間）または
          sleep_min（分）、active_kcal（消費カロリー）、rhr（安静時心拍）、weight_kg（体重）、date（日付。なければ今日）。今日から
          7 日前まで送れます。
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-bold">3. 届いたデータ</h2>
        <p className="text-muted text-xs leading-relaxed">
          手で入れた体重や心拍は書き換えません。その日がまだ空のときだけ、届いた値が記録に入ります。
        </p>
        {days.isPending ? (
          <div className="surface h-20 animate-pulse" aria-busy />
        ) : (days.data ?? []).length === 0 ? (
          <p className="text-ghost text-sm">まだ届いていません</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {(days.data ?? []).map((d) => (
              <li key={d.date} className="surface flex flex-col gap-0.5 px-4 py-3">
                <span className="num text-sm">{d.date.replaceAll("-", "/")}</span>
                <span className="num text-muted text-xs leading-relaxed">
                  {[
                    d.steps !== null && `歩数 ${d.steps.toLocaleString("ja-JP")}`,
                    d.sleep_min !== null && `睡眠 ${sleepLabel(d.sleep_min)}`,
                    d.active_kcal !== null && `消費 ${d.active_kcal.toLocaleString("ja-JP")}kcal`,
                    d.rhr !== null && `安静時心拍 ${d.rhr}`,
                    d.weight_kg !== null && `体重 ${Number(d.weight_kg).toFixed(1)}kg`,
                  ]
                    .filter(Boolean)
                    .join("・")}
                </span>
                <span className="num text-ghost text-[11px]">{when(d.received_at)} に受信</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Button asChild variant="ghost">
        <Link href="/settings">設定に戻る</Link>
      </Button>
    </div>
  );
}
