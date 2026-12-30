import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Atrium",
  description: "个人工具平台",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // 翻译扩展会在 React 接管前向 html 写入主题属性。仅忽略根元素自身的差异。
    <html lang="zh-CN" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
