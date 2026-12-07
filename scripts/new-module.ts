// 用法：npm run new-module -- <id> [显示名]
// 例如：npm run new-module -- budget 记账
// 作用：复制 modules/_template 到 modules/<id>，替换占位符，并登记到 modules.config.ts
import fs from "node:fs";
import path from "node:path";

const [id, name = id] = process.argv.slice(2);
const root = process.cwd();

if (!id || !/^[a-z][a-z0-9_]*$/.test(id)) {
  console.error("模块 id 只能包含小写字母、数字和下划线，且以字母开头。例如：npm run new-module -- budget 记账");
  process.exit(1);
}

const target = path.join(root, "modules", id);
if (fs.existsSync(target)) {
  console.error(`modules/${id} 已经存在`);
  process.exit(1);
}

const camel = id.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
const replace = (s: string) =>
  s.replaceAll("template_module", id).replaceAll("templateModule", camel).replaceAll("模板模块", name);

fs.cpSync(path.join(root, "modules", "_template"), target, { recursive: true });
for (const file of fs.readdirSync(target)) {
  const p = path.join(target, file);
  fs.writeFileSync(p, replace(fs.readFileSync(p, "utf8")));
}

const configPath = path.join(root, "modules.config.ts");
const config = fs
  .readFileSync(configPath, "utf8")
  .replace("// @modules:imports", `// @modules:imports\nimport ${camel} from "@/modules/${id}";`)
  .replace("  // @modules:list", `  // @modules:list\n  ${camel},`);
fs.writeFileSync(configPath, config);

console.log(`✔ 已创建 modules/${id}，并登记到 modules.config.ts`);
console.log("下一步：npm run db:push 同步数据表，然后打开 http://localhost:3000/m/" + id);
