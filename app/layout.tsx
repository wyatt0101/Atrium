import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Atrium",
  applicationName: "Atrium",
  appleWebApp: { capable: true, title: "Atrium", statusBarStyle: "default" },
  // Next.js 的 capable 输出标准 mobile-web-app-capable，兼容旧版 Safari 还需此前缀。
  other: { "apple-mobile-web-app-capable": "yes" },
  icons: { apple: { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" } },
  description: "个人工具平台",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6fa" },
    { media: "(prefers-color-scheme: dark)", color: "#0d0e12" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // 翻译扩展会在 React 接管前向 html 写入主题属性。仅忽略根元素自身的差异。
    <html lang="zh-CN" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
