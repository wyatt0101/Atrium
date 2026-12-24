import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { hashPassword, verifyPassword } from "@/core/auth/password";
import { db } from "@/core/db/client";
import { pins } from "@/modules/finance/schema";

const limit = 5;
const duration = 5 * 60_000;
type Scope = "assets" | "accounts" | "download";

// 旧账本只在首次设置密码时添加独立表，不需要同步或改写已有表。
function readPin(uid: number) {
  if (!db.$client.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='finance_pins'").get())
    return undefined;
  return db.select().from(pins).where(eq(pins.userId, uid)).get();
}
export function hasFinancePin(uid: number) {
  return !!readPin(uid);
}

// 短期凭证绑定本次登录、密码版本和用途。更换密码后旧凭证立即失效。
function sign(req: Request, uid: number, hash: string, scope: Scope, expires: number) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("未配置会话密钥");
  const session = req.headers.get("cookie")?.match(/(?:^|;\s*)session=([^;]+)/)?.[1];
  return createHmac("sha256", secret)
    .update(JSON.stringify(["finance", uid, session, hash, scope, expires]))
    .digest("base64url");
}

export function allowed(req: Request, uid: number, scope: Scope, token = req.headers.get("X-Finance-Grant")) {
  const pin = readPin(uid);
  if (!pin) return true;
  if (!token || !/^\d{13}\.[A-Za-z0-9_-]{43}$/.test(token)) return false;
  const [time, proof] = token.split(".");
  const expires = Number(time);
  if (!Number.isSafeInteger(expires) || expires <= Date.now() || !proof) return false;
  const expected = Buffer.from(sign(req, uid, pin.hash, scope, expires));
  const received = Buffer.from(proof);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export async function mayDownload(req: Request, uid: number) {
  const token = req.method === "POST" ? (await req.formData().catch(() => null))?.get("grant") : null;
  return allowed(req, uid, "download", typeof token === "string" ? token : null);
}

const respond = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const fail = (error: string, status = 400) => respond({ error }, status);
const valid = (pin: unknown): pin is string => typeof pin === "string" && /^[0-9]{6}$/.test(pin);
const changed = () => fail("密码设置已变更，请刷新后重试", 409);

export async function managePin(req: Request, uid: number) {
  const site = req.headers.get("Sec-Fetch-Site");
  if (
    (site && site !== "same-origin") ||
    req.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    return fail("请在 Atrium 内操作", 403);
  const { action, pin, next, scope } = (await req.json().catch(() => null)) ?? {};
  if (!["set", "change", "disable", "unlock"].includes(action)) return fail("操作无效");
  if (action === "unlock" && !["assets", "accounts", "download"].includes(scope)) return fail("用途无效");
  if ((action === "set" || action === "change") && !valid(next)) return fail("请输入 6 位数字密码");
  const record = readPin(uid);
  if (action === "set") {
    if (record) return changed();
    const hash = await hashPassword(next);
    db.$client.exec(`CREATE TABLE IF NOT EXISTS finance_pins (
      user_id INTEGER PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      hash TEXT NOT NULL, failures INTEGER NOT NULL DEFAULT 0, blocked_until INTEGER NOT NULL DEFAULT 0
    )`);
    const result = db.insert(pins).values({ userId: uid, hash }).onConflictDoNothing().run();
    return result.changes ? respond({ ok: true }) : changed();
  }

  if (!record) return changed();
  if (!valid(pin)) return fail("请输入 6 位数字密码");
  const same = and(eq(pins.userId, uid), eq(pins.hash, record.hash));
  // 在异步校验开始前占用一次尝试，避免并发请求绕过次数限制。
  const now = Date.now();
  const attempt = db
    .update(pins)
    .set({
      failures: sql`(${pins.failures} + 1) % ${limit}`,
      blockedUntil: sql`CASE WHEN ${pins.failures} + 1 >= ${limit} THEN ${now + duration} ELSE 0 END`,
    })
    .where(and(same, sql`${pins.blockedUntil} <= ${now}`))
    .returning()
    .get();
  const blocked = () => fail("尝试次数过多，请在 5 分钟后再试", 429);
  if (!attempt) return blocked();
  if (!(await verifyPassword(pin, record.hash))) {
    return attempt.blockedUntil ? blocked() : fail(`密码错误，还可尝试 ${limit - attempt.failures} 次`, 403);
  }
  if (action === "disable") {
    return db.delete(pins).where(same).run().changes ? respond({ ok: true }) : changed();
  }
  const hash = action === "change" ? await hashPassword(next) : record.hash;
  if (!db.update(pins).set({ failures: 0, blockedUntil: 0, hash }).where(same).run().changes)
    return changed();
  if (action === "change") return respond({ ok: true });
  const lifetime = scope === "download" ? 30_000 : duration;
  const expires = Date.now() + lifetime;
  return respond({ token: expires + "." + sign(req, uid, hash, scope, expires), lifetime });
}
