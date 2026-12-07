import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "My Platform",
  description: "个人工具平台",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
