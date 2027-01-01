"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAppData, useRefreshAppData } from "@/components/providers/AppDataProvider";
import { Button } from "@/components/ui/button";
import { conditionNote, POSE_AREAS, POSE_CHANGES, type PoseResult } from "@/lib/ai/pose-compare";
import type { PosePhoto } from "@/lib/poses";
import {
  poseCompareKeys,
  savePoseConsent,
  usePoseComparison,
  usePoseConsent,
} from "@/lib/queries/pose-compare";
import { getSupabase } from "@/lib/supabase/client";

const CONSENT = [
  "送るのは、あなたが選んだ 2 枚だけです。送り先は Anthropic の AI（Claude）です",
  "比べるときにだけ送ります。ほかの写真や、名前・体重などの記録は一緒に送りません",
  "送った写真が AI の学習に使われることはありません",
  "Anthropic 側では原則 30 日以内に削除されます。利用規約違反の疑いと判定された場合や法律上必要な場合は、それより長く保管されることがあります",
  "比べた結果の文章は、このアプリのあなたの記録に残ります。いつでも消せます",
  "同意は、設定からいつでも取り消せます",
];

function Consent({ onAgree, onCancel }: { onAgree: () => Promise<void>; onCancel: () => void }) {
  const { aiEnabled } = useAppData();
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="surface flex flex-col gap-3 px-4 py-4">
      <p className="text-sm font-bold">ポーズ写真を AI に送ることへの同意</p>
      <ul className="text-muted flex list-disc flex-col gap-1.5 pl-4 text-xs leading-relaxed">
        {CONSENT.map((c) => (
          <li key={c}>{c}</li>
        ))}
        {!aiEnabled && <li>設定の「AI 機能を使う」も一緒にオンになります</li>}
      </ul>
      <label className="flex min-h-12 items-center gap-3 text-sm">
        <input
          type="checkbox"
          checked={adult}
          onChange={(e) => setAdult(e.target.checked)}
          className="accent-accent size-5 shrink-0"
        />
        18 歳以上で、写っているのは自分だけです
      </label>
      {error && <p className="text-warn text-xs">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          やめる
        </Button>
        <Button
          type="button"
          disabled={!adult || busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await onAgree();
            } catch {
              setError("保存できませんでした。通信を確かめて、もう一度お試しください");
              setBusy(false);
            }
          }}
        >
          同意する
        </Button>
      </div>
    </div>
  );
}

export function PoseResultView({ result }: { result: PoseResult }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="border-accent border-l-2 pl-3 text-sm leading-relaxed">
        {conditionNote(result)}
      </p>
      <ul className="flex flex-col gap-1.5">
        {result.areas.map((a) => (
          <li key={a.area} className="surface flex flex-col gap-1 px-4 py-3">
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-muted text-xs">{POSE_AREAS[a.area]}</span>
              <span className="text-right text-sm">{POSE_CHANGES[a.change]}</span>
            </span>
            {a.seen && <span className="text-muted text-xs leading-relaxed">{a.seen}</span>}
          </li>
        ))}
      </ul>
      {result.tips.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-bold">次に撮るとき</p>
          {result.tips.map((t) => (
            <p key={t.tip} className="text-sm leading-relaxed">
              {t.tip}
              <span className="text-muted block text-xs">{t.reason}</span>
            </p>
          ))}
        </div>
      )}
      <p className="text-ghost text-xs leading-relaxed">
        AI が 2 枚の見え方を言葉にしたものです。写真から体脂肪率や筋肉量は分かりません。
      </p>
    </div>
  );
}

/** What the AI sees to differ between two photos of one pose. Asks for consent first. */
export function PoseCompare({ before, after }: { before: PosePhoto; after: PosePhoto }) {
  const { userId } = useAppData();
  const refreshAppData = useRefreshAppData();
  const queryClient = useQueryClient();
  const consent = usePoseConsent(userId);
  const saved = usePoseComparison(before.id, after.id);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = poseCompareKeys.pair(before.id, after.id);

  async function compare() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/pose-compare", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: [before.id, after.id] }),
      });
      const json = (await res.json().catch(() => null)) as {
        result?: PoseResult;
        error?: string;
      } | null;
      if (!res.ok || !json?.result) throw new Error(json?.error);
      queryClient.setQueryData(key, json.result);
    } catch (e) {
      // A failed fetch carries the browser's own English message, so it is not shown.
      setError(
        e instanceof Error && e.message && !(e instanceof TypeError)
          ? e.message
          : "比べられませんでした。少し待ってからもう一度お試しください",
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("この比較の結果を消します。写真は消えません。")) return;
    const { error: failed } = await getSupabase()
      .from("pose_comparisons")
      .delete()
      .eq("before_id", before.id)
      .eq("after_id", after.id);
    if (failed) return setError("消せませんでした。もう一度お試しください");
    setError(null);
    queryClient.setQueryData(key, null);
  }

  if (before.pose !== after.pose)
    return (
      <p className="text-ghost text-xs leading-relaxed">
        同じポーズの写真を 2 枚選ぶと、AI に見え方の違いを聞けます
      </p>
    );
  if (consent.isPending || saved.isPending)
    return <div className="surface h-12 animate-pulse" aria-busy />;

  return (
    <div className="flex flex-col gap-3">
      {saved.data ? (
        <>
          <PoseResultView result={saved.data} />
          <Button type="button" variant="ghost" onClick={() => void remove()}>
            この結果を消す
          </Button>
        </>
      ) : asking ? (
        <Consent
          onCancel={() => setAsking(false)}
          onAgree={async () => {
            await savePoseConsent(userId, true);
            queryClient.setQueryData(poseCompareKeys.consent, true);
            void refreshAppData();
            setAsking(false);
            await compare();
          }}
        />
      ) : (
        <>
          <Button
            type="button"
            size="lg"
            disabled={busy}
            onClick={() => {
              if (!navigator.onLine) return setError("AI で比べるには通信が必要です");
              if (!consent.data) return setAsking(true);
              void compare();
            }}
          >
            {busy ? "比べています…" : "AI に見え方の違いを聞く"}
          </Button>
          <p className="text-ghost text-xs leading-relaxed">
            点数や体脂肪率は出しません。見える違いだけを言葉にします
          </p>
        </>
      )}
      {error && <p className="text-warn text-sm leading-relaxed">{error}</p>}
    </div>
  );
}
