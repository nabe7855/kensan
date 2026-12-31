import type { Metadata } from "next";
import { CrossAnalysis } from "@/components/analysis/CrossAnalysis";

export const metadata: Metadata = { title: "記録どうしの関係 | 研鑽" };

export default function CrossAnalysisPage() {
  return <CrossAnalysis />;
}
