import type { Metadata } from "next";
import { ReportScreen } from "@/components/checkin/ReportScreen";

export const metadata: Metadata = { title: "レポート | 研鑽" };

export default function CheckinPage() {
  return <ReportScreen />;
}
