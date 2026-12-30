// 模块注册表：这里列出的模块才会启用。
// 新增模块：npm run new-module -- <id> [显示名]（会自动修改本文件）
// 停用模块：删掉对应的 import 和列表里的那一行即可
import type { PlatformModule } from "@/core/module-types";
// @modules:imports
import review from "@/modules/review";
import daily from "@/modules/daily";
import finance from "@/modules/finance";
import notes from "@/modules/notes";
import library from "@/modules/library";

export const modules: PlatformModule[] = [
  // @modules:list
  daily,
  finance,
  library,
  notes,
  review,
];

const ids = new Set<string>();
for (const m of modules) {
  if (ids.has(m.id)) throw new Error(`modules.config.ts 中模块 id 重复：${m.id}`);
  ids.add(m.id);
}

export function getModule(id: string) {
  return modules.find((m) => m.id === id);
}
