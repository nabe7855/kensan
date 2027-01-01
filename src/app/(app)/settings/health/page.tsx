import type { Metadata } from "next";
import { HealthLink } from "@/components/settings/HealthLink";

export const metadata: Metadata = { title: "Apple Health 連携 | 研鑽" };

export default function HealthLinkPage() {
  return <HealthLink />;
}
