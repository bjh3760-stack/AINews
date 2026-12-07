import type { Metadata } from "next";
import "./globals.css";

declare const __GITHUB_PAGES__: boolean;

const faviconPath = __GITHUB_PAGES__ ? "/AINews/favicon.svg" : "/favicon.svg";

export const metadata: Metadata = {
  title: "AI Tech Daily Brief | Storage Intelligence",
  description:
    "09:00·14:00·16:00 KST AI, memory, and storage technology briefing archive.",
  other: {
    "codex-preview": "development",
  },
  icons: {
    icon: faviconPath,
    shortcut: faviconPath,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
