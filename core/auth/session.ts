// 登录会话：把用户 id 放进一个签名过的 JWT，存在 httpOnly Cookie 里。
// 这个文件不访问数据库，所以 proxy.ts 也能用它做快速检查。
import { jwtVerify, SignJWT } from "jose";

export const SESSION_COOKIE = "session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 天

function getKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET 未设置或少于 32 个字符，请检查 .env.local（参考 .env.example）");
  }
  return new TextEncoder().encode(secret);
}

export function createSessionToken(userId: number) {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(getKey());
}

/** 校验 token，成功返回用户 id，失败返回 null */
export async function verifySessionToken(token: string | undefined): Promise<number | null> {
  if (!token) return null;
  const key = getKey();
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    const id = Number(payload.sub);
    return Number.isInteger(id) ? id : null;
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  };
}
