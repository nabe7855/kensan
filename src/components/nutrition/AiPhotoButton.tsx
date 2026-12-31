"use client";

import { Camera } from "lucide-react";
import { useRef, useState } from "react";
import { useAppData, useRefreshAppData } from "@/components/providers/AppDataProvider";
import { useSync } from "@/components/providers/SyncProvider";
import { Button } from "@/components/ui/button";
import { fitWithin } from "@/lib/poses";

/** Shrinks the photo to `maxEdge` on its long side and returns it as base64 JPEG. */
async function toJpegBase64(file: File, maxEdge: number): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const { width, height } = fitWithin(bitmap.width, bitmap.height, maxEdge);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85).split(",")[1]!;
}

/** POSTs a photo to an AI route and returns its JSON, or throws the route's own message. */
export async function postPhoto<T>(url: string, data: string): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mediaType: "image/jpeg", data }),
  });
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !json) throw new Error(json?.error ?? "読み取れませんでした");
  return json;
}

type Props = {
  label: string;
  hint: string;
  /** What is sent, for the opt-in sentence: 「撮った写真を…」. */
  purpose: string;
  maxEdge: number;
  /** Open the camera straight away instead of offering the photo library too. */
  cameraOnly?: boolean;
  variant?: "secondary" | "outline";
  onPhoto: (base64: string) => Promise<void>;
};

/** A photo sent to the AI: asks to opt in first, shrinks the photo, and shows what went wrong. */
export function AiPhotoButton({
  label,
  hint,
  purpose,
  maxEdge,
  cameraOnly,
  variant = "secondary",
  onPhoto,
}: Props) {
  const { userId, aiEnabled } = useAppData();
  const refreshAppData = useRefreshAppData();
  const { write } = useSync();
  const input = useRef<HTMLInputElement>(null);
  const [asking, setAsking] = useState(false);
  const [enabled, setEnabled] = useState(aiEnabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enable() {
    await write({
      table: "profiles",
      kind: "update",
      match: { user_id: userId },
      payload: { ai_enabled: true },
    });
    setEnabled(true);
    setAsking(false);
    void refreshAppData();
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      await onPhoto(await toJpegBase64(file, maxEdge));
    } catch (e) {
      setError(e instanceof Error ? e.message : "読み取れませんでした");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  if (asking) {
    return (
      <div className="surface flex flex-col gap-3 px-4 py-4">
        <p className="text-sm font-bold">AI 機能をオンにしますか？</p>
        <p className="text-muted text-xs leading-relaxed">
          撮った写真を AI（Anthropic の Claude）に送って{purpose}。送った内容が AI
          の学習に使われることはありません。設定からいつでもオフにできます。
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="ghost" onClick={() => setAsking(false)}>
            やめる
          </Button>
          <Button type="button" onClick={() => void enable()}>
            オンにする
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture={cameraOnly ? "environment" : undefined}
        className="hidden"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      <Button
        type="button"
        variant={variant}
        disabled={busy}
        onClick={() => {
          if (!navigator.onLine) return setError("読み取りには通信が必要です");
          if (!enabled) return setAsking(true);
          input.current?.click();
        }}
      >
        <Camera aria-hidden className="size-5" />
        {busy ? "読み取り中…" : label}
      </Button>
      {error ? (
        <p className="text-warn text-xs leading-relaxed">{error}</p>
      ) : (
        <p className="text-ghost text-xs leading-relaxed">{hint}</p>
      )}
    </div>
  );
}
