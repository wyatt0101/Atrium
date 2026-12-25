// 本模块的页面：/m/template_module/...
// 这是服务端组件，可以直接查数据库。slug 是模块 id 之后的路径，可用来做子页面。
import { Card, PageHeader } from "@/core/ui";
import type { ModuleContext } from "@/core/module-types";
import { listItems } from "./api";
import { AddItemForm, DeleteButton } from "./client";

export function Page({ slug, user }: ModuleContext) {
  // 子页面示例：/m/template_module/about
  if (slug[0] === "about") {
    return <PageHeader title="关于" description="这是一个子页面示例" />;
  }

  const items = listItems(user.id);
  return (
    <>
      <PageHeader title="模板模块" description="这是新模块的起点，按需修改 modules/template_module/ 下的文件" />
      <Card className="space-y-4">
        <AddItemForm />
        {items.length === 0 ? (
          <p className="text-sm text-muted">还没有数据</p>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((item) => (
              <li key={item.id} className="flex items-center justify-between py-2 text-sm">
                <span>{item.title}</span>
                <DeleteButton id={item.id} title={item.title} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
