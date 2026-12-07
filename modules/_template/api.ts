// 本模块的接口：/api/m/template_module/...
// 平台已经做好登录校验，ctx.user 就是当前用户。查询时一定要带上 user_id 条件。
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/core/db/client";
import type { PlatformModule } from "@/core/module-types";
import { templateModuleItems } from "./schema";

export function listItems(userId: number) {
  return db
    .select()
    .from(templateModuleItems)
    .where(eq(templateModuleItems.userId, userId))
    .orderBy(desc(templateModuleItems.id))
    .all();
}

export const api: PlatformModule["api"] = {
  // GET /api/m/template_module → 列出当前用户的条目
  GET: (_req, { user }) => Response.json(listItems(user.id)),

  // POST /api/m/template_module  body: { title } → 新增一条
  POST: async (req, { user }) => {
    const body = (await req.json().catch(() => null)) as { title?: unknown } | null;
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    if (!title) return Response.json({ error: "title 不能为空" }, { status: 400 });
    const row = db.insert(templateModuleItems).values({ userId: user.id, title }).returning().get();
    return Response.json(row, { status: 201 });
  },

  // DELETE /api/m/template_module/<id> → 删除一条
  DELETE: (_req, { slug, user }) => {
    const id = Number(slug[0]);
    if (!Number.isInteger(id)) return Response.json({ error: "缺少 id" }, { status: 400 });
    db.delete(templateModuleItems)
      .where(and(eq(templateModuleItems.id, id), eq(templateModuleItems.userId, user.id)))
      .run();
    return new Response(null, { status: 204 });
  },
};
