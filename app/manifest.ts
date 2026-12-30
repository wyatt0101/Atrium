import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Atrium",
    short_name: "Atrium",
    description: "个人工具平台",
    lang: "zh-CN",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f5f6fa",
    theme_color: "#f5f6fa",
    icons: [
      { src: "/atrium-192.png", sizes: "192x192", type: "image/png" },
      { src: "/atrium-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
