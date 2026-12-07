import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  // 平台表 + 所有模块的表（以 _ 开头的目录，例如 _template，不参与）
  schema: ["./core/db/schema.ts", "./modules/[!_]*/schema.ts"],
  dbCredentials: { url: process.env.DATABASE_PATH ?? "data/app.db" },
});
