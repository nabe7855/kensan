import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ExerciseAnalysis } from "@/components/analysis/ExerciseAnalysis";

export const metadata: Metadata = { title: "種目の分析 | 研鑽" };

export default async function ExerciseAnalysisPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  return <ExerciseAnalysis exerciseId={id} />;
}
