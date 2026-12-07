import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { verifyPassword } from "@/core/auth/password";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/core/auth/session";
import { db } from "@/core/db/client";
import { users } from "@/core/db/schema";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { username?: unknown; password?: unknown } | null;
  const username = typeof body?.username === "string" ? body.username.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";

  const row = username ? db.select().from(users).where(eq(users.username, username)).get() : undefined;
  const ok = row ? await verifyPassword(password, row.passwordHash) : false;
  if (!row || !ok) {
    return NextResponse.json({ error: "用户名或密码错误" }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await createSessionToken(row.id), sessionCookieOptions());
  return res;
}
