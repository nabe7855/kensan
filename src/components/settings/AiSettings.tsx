"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAppData, useRefreshAppData } from "@/components/providers/AppDataProvider";
import { useSync } from "@/components/providers/SyncProvider";
import { poseCompareKeys, savePoseConsent, usePoseConsent } from "@/lib/queries/pose-compare";
import { Toggle } from "./TrainingSettings";

/** Opt in or out of the AI features. Spend is shown only on the admin page. */
export function AiSettings() {
  const { userId, aiEnabled } = useAppData();
  const refreshAppData = useRefreshAppData();
  const { write } = useSync();
  const [enabled, setEnabled] = useState(aiEnabled);
  const queryClient = useQueryClient();
  const poseConsent = usePoseConsent(userId);
  const [error, setError] = useState<string | null>(null);

  async function save(v: boolean) {
    setEnabled(v);
    await write({
      table: "profiles",
      kind: "update",
      match: { user_id: userId },
      payload: { ai_enabled: v },
    });
    void refreshAppData();
  }

  async function withdrawPose() {
    setError(null);
    try {
      await savePoseConsent(userId, false);
      queryClient.setQueryData(poseCompareKeys.consent, false);
    } catch {
      setError("取り消せませんでした。通信を確かめて、もう一度お試しください");
    }
  }

  return (
    <>
      <Toggle
        label="AI 機能を使う"
        note="写真や記録を AI（Anthropic の Claude）に送って読み取り・分析します。送った内容が AI の学習に使われることはありません"
        checked={enabled}
        onChange={(v) => void save(v)}
      />
      {/* Given only on the compare screen, where what is sent is explained; withdrawn here. */}
      {poseConsent.data && (
        <Toggle
          label="ポーズ写真を AI に送る"
          note="オフにすると同意を取り消し、写真は送られなくなります。もう一度使うときは、比べる画面で同意します"
          checked
          onChange={() => void withdrawPose()}
        />
      )}
      {error && <p className="text-warn text-sm">{error}</p>}
    </>
  );
}
