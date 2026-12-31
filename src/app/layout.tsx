import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "@fontsource-variable/noto-sans-jp/index.css";
import "./globals.css";

const barlow = localFont({
  src: [
    { path: "./fonts/barlow-condensed-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/barlow-condensed-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-barlow-condensed",
  display: "swap",
});

export const metadata: Metadata = {
  title: "研鑽 KENSAN",
  description: "最後まで、研ぎ切る。",
  applicationName: "研鑽",
  appleWebApp: { capable: true, title: "研鑽", statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/apple-touch-icon.png", icon: "/icons/icon-192.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0A0A0C",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja" className={barlow.variable}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
