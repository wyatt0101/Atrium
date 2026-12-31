import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("Finance 密码按账号隔离，保护资产、账户管理和下载", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "finance-pin-"));
  process.env.DATABASE_PATH = join(dir, "book.db");
  process.env.SESSION_SECRET = "test-".repeat(10);
  execFileSync(process.execPath, ["node_modules/drizzle-kit/bin.cjs", "push"], { env: process.env });
  const { db } = await import("@/core/db/client");
  const { users } = await import("@/core/db/schema");
  const { api } = await import("./api");
  const { save } = await import("./data");
  const { mayDownload } = await import("@/core/finance/pin");
  t.after(() => {
    db.$client.close();
    rmSync(dir, { recursive: true, force: true });
  });
  for (const username of ["one", "two"]) db.insert(users).values({ username, passwordHash: "test" }).run();
  const account = {
    name: "钱包",
    kind: "cash",
    currency: "CNY",
    color: "#abcd12",
    opening: 135790,
    opened: "2024-01-01",
    archived: false,
  };
  save(1, "accounts", account);
  const call = (
    path: string,
    body?: object,
    grant = "",
    id = 1,
    session = "abc",
    method: "POST" | "GET" | "DELETE" | "PATCH" = body ? "POST" : "GET"
  ) =>
    api[method](
      new Request("http://localhost/api/m/finance/" + path, {
        method,
        body: body && JSON.stringify(body),
        headers: {
          "Content-Type": "application/json",
          "X-Finance-Grant": grant,
          cookie: "session=" + session,
        },
      }),
      { slug: path.split("?")[0].split("/"), user: { id, username: id === 1 ? "one" : "two" } }
    );
  const pin = "012345";
  const unlock = async (scope: string) =>
    (await (await call("pin", { action: "unlock", scope, pin })).json()).token;
  const report = async (token = "", uid = 1, session = "abc") =>
    (await call("summary", undefined, token, uid, session)).json();

  assert.equal((await report()).current.total, account.opening);
  assert.equal((await call("pin", { action: "set", next: "12345" })).status, 400);
  assert.equal((await call("pin", { action: "set", next: "１２３４５６" })).status, 400);
  assert.equal((await call("pin", { action: "set", next: pin })).status, 200);
  assert.equal((await call("pin", { action: "set", next: "222222" })).status, 409);
  assert.equal((await report("", 2)).pinEnabled, false);
  assert.equal((await call("pin", { action: "disable", pin: "111111" })).status, 403);
  const locked = await report();
  assert.equal(locked.locked, true);
  assert.equal(locked.accounts[0].name, account.name);
  for (const key of ["current", "trend", "assets", "valuations"]) assert(!Object.hasOwn(locked, key));
  for (const path of ["daily?from=2024-01-01", "options", "summary"]) {
    const data = await (await call(path)).text();
    assert.doesNotMatch(data, /opening|135790|hash|blockedUntil/);
  }
  for (const resource of ["rates", "valuations", "accounts", "account-preferences", "reconcile"]) {
    assert.equal((await call(resource, {})).status, 403);
  }
  assert.equal((await call("accounts/1", undefined, "", 1, "abc", "DELETE")).status, 403);
  assert.equal((await call("accounts/1", account, "", 1, "abc", "PATCH")).status, 403);
  assert.equal((await call("export")).status, 403);
  assert.equal((await call("settings", { hidden: true })).status, 200);
  const categoryId = locked.categories.find((c: { kind: string }) => c.kind === "expense").id;
  assert.equal(
    (
      await call("transactions", {
        kind: "expense",
        amount: 100,
        date: "2024-01-02",
        time: "10:10",
        accountId: 1,
        categoryId,
        note: "午餐",
      })
    ).status,
    200
  );
  const assets = await unlock("assets");
  assert.equal((await report(assets)).current.total, account.opening - 100);
  assert.equal((await report(assets, 1, "another")).locked, true);
  assert.equal((await report(assets + "x")).locked, true);
  assert.equal((await call("accounts", account, assets)).status, 403);
  const prefs = {ids:[1], defaultAccounts:{expense:1,income:null}};
  assert.equal((await call("account-preferences", prefs, assets)).status, 403);
  const accounts = await unlock("accounts");
  assert.equal((await call("account-preferences", prefs, accounts)).status, 200);
  assert.equal((await report()).defaultAccounts.expense, 1);
  assert.equal((await call("accounts", { ...account, name: "另一个钱包" }, accounts)).status, 200);
  const download = await unlock("download");
  const downloadRequest = (grant: string) =>
    new Request("http://localhost/api/data/backup", {
      method: "POST",
      headers: { cookie: "session=abc" },
      body: new URLSearchParams({ grant }),
    });
  assert.equal(await mayDownload(downloadRequest(assets), 1), false);
  assert.equal(await mayDownload(downloadRequest(download), 1), true);
  assert.equal((await report(download)).locked, true);
  const exported = await api.POST(downloadRequest(download), {
    user: { id: 1, username: "one" },
    slug: ["export"],
  });
  assert.equal(exported.status, 200);
  assert.doesNotMatch(await exported.text(), /hash|blockedUntil|012345/);
  assert.equal((await call("pin", { action: "change", pin, next: "654321" })).status, 200);
  assert.equal((await report(assets)).locked, true);
  assert.equal(await mayDownload(downloadRequest(download), 1), false);
  for (let i = 0; i < 5; i++) {
    assert.equal((await call("pin", { action: "unlock", scope: "assets", pin })).status, i === 4 ? 429 : 403);
  }
  assert.equal((await call("pin", { action: "disable", pin: "654321" })).status, 429);
  db.$client.prepare("UPDATE finance_pins SET blocked_until = 0 WHERE user_id = 1").run();
  assert.equal((await call("pin", { action: "disable", pin: "654321" })).status, 200);
  assert.equal((await report()).pinEnabled, false);
});
