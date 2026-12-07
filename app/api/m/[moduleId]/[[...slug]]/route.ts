// 通用接口入口：/api/m/<模块id>/... → 交给对应模块的 api 处理
import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/core/auth/current-user";
import type { HttpMethod } from "@/core/module-types";
import { getModule } from "@/modules.config";

type Ctx = RouteContext<"/api/m/[moduleId]/[[...slug]]">;

async function dispatch(method: HttpMethod, req: NextRequest, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "未登录" }, { status: 401 });

  const { moduleId, slug = [] } = await ctx.params;
  const mod = getModule(moduleId);
  if (!mod) return Response.json({ error: `模块 ${moduleId} 不存在或未启用` }, { status: 404 });

  const handler = mod.api?.[method];
  if (!handler) return Response.json({ error: `模块不支持 ${method} 请求` }, { status: 405 });

  try {
    return await handler(req, { slug, user });
  } catch (err) {
    console.error(`[module:${moduleId}] ${method} /${slug.join("/")} 出错：`, err);
    return Response.json({ error: "模块内部错误" }, { status: 500 });
  }
}

export const GET = (req: NextRequest, ctx: Ctx) => dispatch("GET", req, ctx);
export const POST = (req: NextRequest, ctx: Ctx) => dispatch("POST", req, ctx);
export const PUT = (req: NextRequest, ctx: Ctx) => dispatch("PUT", req, ctx);
export const PATCH = (req: NextRequest, ctx: Ctx) => dispatch("PATCH", req, ctx);
export const DELETE = (req: NextRequest, ctx: Ctx) => dispatch("DELETE", req, ctx);
