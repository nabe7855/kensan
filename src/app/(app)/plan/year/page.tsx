import type { Metadata } from "next";
import { YearPlan } from "@/components/plan/YearPlan";

export const metadata: Metadata = { title: "年間計画 | 研鑽" };

export default function YearPlanPage() {
  return <YearPlan />;
}
