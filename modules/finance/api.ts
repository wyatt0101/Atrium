import type { ModuleApiHandler, PlatformModule } from "@/core/module-types";
import { dateOffset, shanghai, validDate } from "@/core/finance/model";
import { check, daily, Invalid, ledger, options, remove, save } from "./data";
import { activitySummary, summary, type View } from "./ledger";
import { allowed, hasFinancePin, managePin, mayDownload } from "@/core/finance/pin";
import type { AccountChoice } from "@/core/finance/model";

function accountChoices(accounts: AccountChoice[]) {
  return accounts.map(({ id, name, kind, currency, icon, color, archived, opened }) => ({
    id,
    name,
    kind,
    currency,
    icon,
    color,
    archived,
    opened,
  }));
}

const handler: ModuleApiHandler = async (req, { slug, user: { id: uid } }) => {
  const [resource, key] = slug;
  const fail = () => Response.json({ error: "未找到记录" }, { status: 404 });
  const json = (data: unknown, headers: Record<string, string> = {}) =>
    Response.json(data, { headers: { "Cache-Control": "private, no-store", ...headers } });
  try {
    const locked = () => Response.json({ error: "请先输入 Finance 密码" }, { status: 403 });
    if (resource === "pin" && req.method === "POST" && slug.length === 1) return managePin(req, uid);
    if (req.method === "GET" || (req.method === "POST" && resource === "export")) {
      const query = new URL(req.url).searchParams;
      if (resource === "daily") {
        const from = query.get("from") ?? "",
          to = query.get("to") ?? from;
        check(validDate(from) && validDate(to) && to >= from && to <= dateOffset(from, 41), "查询范围无效");
        const result = daily(uid, from, to);
        if (result.options) result.options.accounts = accountChoices(result.options.accounts);
        return json(result);
      }
      if (resource === "options") {
        const data = options(uid);
        return json({ ...data, accounts: accountChoices(data.accounts) });
      }

      if (resource === "summary") {
        const today = shanghai().date,
          month = query.get("month") ?? today.slice(0, 7);
        check(validDate(month + "-01") && month <= today.slice(0, 7));
        const book = ledger(uid);
        const { accounts, categories, rates, valuations, hidden, recentId, defaultAccounts } = book;
        const pinEnabled = hasFinancePin(uid);
        if (pinEnabled && !allowed(req, uid, "assets") && !allowed(req, uid, "accounts")) {
          return json({
            ...activitySummary(book, month, today),
            accounts: accountChoices(accounts),
            categories,
            rates,
            hidden,
            recentId,
            defaultAccounts,
            pinEnabled,
            locked: true,
          } satisfies View);
        }
        return json({
          ...summary(book, month, today),
          pinEnabled,
          locked: false,
          accounts,
          categories,
          rates,
          valuations,
          hidden,
          recentId,
          defaultAccounts,
        } satisfies View);
      }
      if (resource === "export") {
        if (!(await mayDownload(req, uid))) return locked();
        const { entries, accounts, categories, rates, valuations, hidden, defaultAccounts } = ledger(uid);
        return json(
          {
            version: 3,
            exportedAt: new Date().toISOString(),
            settings: { hidden, defaultAccounts, baseCurrency: "CNY", rateScale: 1000000, amountUnit: "minor" },
            accounts,
            categories,
            transactions: entries,
            rates,
            valuations,
          },
          { "Content-Disposition": 'attachment; filename="finance-' + shanghai().date + '.json"' }
        );
      }
      return fail();
    }
    if (slug.length !== (req.method === "POST" ? 1 : 2)) return fail();
    const id = Number(key);
    if (req.method !== "POST") check(Number.isSafeInteger(id) && id > 0);
    const protectedAction = ["accounts", "account-preferences", "reconcile", "valuations", "rates"].includes(resource);
    if (req.method === "DELETE") {
      if (protectedAction && !allowed(req, uid, "accounts")) return locked();
      return remove(uid, resource, id) ? json({ ok: true }) : fail();
    }
    const body = await req.json().catch(() => null);
    check(body && typeof body === "object" && !Array.isArray(body));
    if (protectedAction && !allowed(req, uid, "accounts")) return locked();
    return json(save(uid, resource, body, req.method === "POST" ? undefined : id));
  } catch (error) {
    if (error instanceof Error && error.message.includes("no such table: finance_")) {
      return Response.json({ error: "尚未创建 Finance 数据表，请先备份并同步数据库结构。" }, { status: 503 });
    }
    if (error instanceof Invalid || error instanceof RangeError)
      return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
};
export const api = {
  GET: handler,
  POST: handler,
  PATCH: handler,
  DELETE: handler,
} satisfies PlatformModule["api"];
