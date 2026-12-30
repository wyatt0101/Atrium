// 请求进入页面/接口之前的快速检查：没有有效登录 Cookie 就拦下来。
// （这里只验签名，不查数据库；完整校验在 core/auth/current-user.ts）
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/core/auth/session";

// 安装时系统可能不携带登录 Cookie，只公开清单及对应的应用图标。
const installFiles = new Set(["/manifest.webmanifest", "/apple-touch-icon.png", "/atrium-192.png", "/atrium-512.png"]);

export async function proxy(req: NextRequest) {
  if (installFiles.has(req.nextUrl.pathname)) return NextResponse.next();
  const userId = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (userId !== null) return NextResponse.next();

  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = {
  // 登录页、登录接口和静态资源不拦截
  matcher: ["/((?!_next/static|_next/image|favicon.ico|login|api/auth/login).*)"],
};
