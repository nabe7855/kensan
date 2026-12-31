"use client";

import { readingToForm, type LabelFormValues, type LabelReading } from "@/lib/ai/label-reading";
import { AiPhotoButton, postPhoto } from "./AiPhotoButton";

/** Photo of the package's nutrition label → fills the form. Opt-in, since the photo goes to the AI. */
export function LabelScan({ onRead }: { onRead: (values: LabelFormValues) => void }) {
  return (
    <AiPhotoButton
      label="栄養成分表示を撮影して読み取る"
      hint="パッケージ裏の表示を正面から、数字がはっきり見えるように撮ってください"
      purpose="数値を読み取ります"
      // The model reads up to about 1568 px; small print needs all of it.
      maxEdge={1568}
      cameraOnly
      onPhoto={async (data) => {
        const { reading } = await postPhoto<{ reading?: LabelReading }>("/api/ai/label", data);
        if (!reading) throw new Error("読み取れませんでした");
        onRead(readingToForm(reading));
      }}
    />
  );
}
