import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["heic-decode"],
  cacheComponents: true,
  partialPrefetching: true,
  // 使用 --webpack 构建时，复用相同的 Tailwind loader。
  webpack(config) {
    // libheif 已将 WASM 与运行时代码打包，不再分析包内的动态 require。
    config.module.noParse = [config.module.noParse, /libheif-wasm[\\/]libheif-bundle\.js$/].flat().filter(Boolean);
    config.module.rules.push({
      test: /globals\.css$/,
      enforce: "pre",
      use: ["@tailwindcss/turbopack"],
    });
    return config;
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
