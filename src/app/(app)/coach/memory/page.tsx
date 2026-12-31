import type { Metadata } from "next";
import { MemoryScreen } from "@/components/memory/MemoryScreen";

export const metadata: Metadata = { title: "コーチの記憶 | 研鑽" };

export default function MemoryPage() {
  return <MemoryScreen />;
}
