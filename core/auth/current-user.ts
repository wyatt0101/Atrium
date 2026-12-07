// 获取当前登录用户（真正的权限校验在这里做：token 有效 + 数据库里确实有这个用户）
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/core/db/client";
import { users } from "@/core/db/schema";
import type { User } from "@/core/module-types";
import { SESSION_COOKIE, verifySessionToken } from "./session";

export const getCurrentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const userId = await verifySessionToken(token);
  if (userId === null) return null;
  const row = db
    .select({ id: users.id, username: users.username })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  return row ?? null;
});

/** 页面里使用：未登录时跳转到登录页 */
export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
