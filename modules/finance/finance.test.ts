// 用全新临时库验证 Drizzle 表结构、交易计算与导出，绝不加载 .env.local 中的生产库。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { initialAccountId, convert, entryAmounts, parseDecimal, ONE, validDate, type Account, type Entry } from "@/core/finance/model";
import { pressKey } from "./keypad";
import { allocation, balances, cumulativeTotals, previousTotals, summary, totals } from "./ledger";
import { treemap } from "./treemap";

test("记一笔数字键保留小数点和末尾零，按币种和汇率限制精度", () => {
  const type = (keys: string, places = 2) =>
    [...keys].reduce((value, key) => pressKey(value, key, places), "");
  assert.equal(type("00023..409"), "23.40");
  assert.equal(type(".05"), "0.05");
  assert.equal(type("0000"), "0");
  assert.equal(pressKey("12.3", "back", 2), "12.");
  assert.equal(pressKey("", "back", 2), "");
  assert.equal(pressKey("12.30", "clear", 2), "");
  assert.equal(type("123.", 0), "123");
  assert.equal(type("5.1234567", 6), "5.123456");
});

test("矩形树图按金额分配面积，不重叠且不超出边界", () => {
  for (const values of [
    [],
    [100],
    [8, 8, 8],
    [302290, 179650, 127790, 22080, 18600, 18280, 11690],
    [99999, 1],
  ]) {
    const tiles = treemap(values);
    const sum = values.reduce((s, n) => s + n, 0);
    assert.equal(tiles.length, values.length);
    for (const [i, t] of tiles.entries()) {
      assert(t.left >= 0 && t.top >= 0 && t.left + t.width <= 100.000001 && t.top + t.height <= 100.000001);
      assert(Math.abs((t.width * t.height) / 10000 - values[i] / sum) < 1e-9);
      for (const b of tiles.slice(0, i)) {
        assert(
          t.left >= b.left + b.width ||
            b.left >= t.left + t.width ||
            t.top >= b.top + b.height ||
            b.top >= t.top + t.height
        );
      }
    }
  }
});

test("金额精度、汇率舍入和闰日", () => {
  assert.equal(parseDecimal("18.20", 2), 1820);
  assert.ok(Number.isNaN(parseDecimal("1.123", 2)));
  assert.ok(Number.isNaN(parseDecimal("20.1", 0)));
  assert.equal(convert(1, "USD", 7_500_000), 8);
  assert.equal(convert(-1, "USD", 7_500_000), -8);
  assert.equal(convert(100, "JPY", 45_000), 450);
  assert.equal(validDate("2024-02-29"), true);
  assert.equal(validDate("2025-02-29"), false);
  assert.equal(validDate("2025-02-00"), false);
});
test("账户分布按正余额折算占比，零余额和负余额不占用比例", () => {
  const snapshot = {
    key: "2026-01",
    total: 60,
    accounts: [80, 20, -40, 0].map((base, id) => ({ id, native: base, base })),
  };
  assert.deepEqual(
    allocation(snapshot).map((a) => a.share),
    [0.8, 0.2, 0, 0]
  );
  assert.deepEqual(
    allocation({ ...snapshot, accounts: snapshot.accounts.slice(2) }).map((a) => a.share),
    [0, 0]
  );
  assert.deepEqual(allocation({ ...snapshot, accounts: [] }), []);
});
test("Finance 临时账本集成", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "finance-test-"));
  process.env.DATABASE_PATH = join(dir, "book.db");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  execFileSync(process.execPath, ["node_modules/drizzle-kit/bin.cjs", "push"], { env: process.env });
  const { db } = await import("@/core/db/client");
  const { users } = await import("@/core/db/schema");
  const { financialRecap } = await import("./recap");
  const { daily, save, options, ledger, remove } = await import("./data");
  const { api } = await import("./api");
  for (const username of ["甲", "乙"]) db.insert(users).values({ username, passwordHash: "test" }).run();
  // 模拟升级前尚未建立偏好表的账本。
  db.$client.exec("DROP TABLE finance_account_preferences");
  const o = options(1);
  assert.equal(o.categories.length, options(1).categories.length);
  const parent = o.categories.find((c) => c.name === "餐饮")!;
  const lunch = o.categories.find((c) => c.name === "午餐")!;
  const wage = o.categories.find((c) => c.name === "工资")!;
  const create = (uid: number, name: string, opening: number, kind = "bank", currency = "CNY") =>
    save(uid, "accounts", {
      name,
      kind,
      currency,
      opening,
      opened: "2023-01-01",
      color: "#3355aa",
      archived: false,
      rate: 7 * ONE,
    }) as Account;
  const bank = create(1, "银行", 100000),
    cash = create(1, "现金", 0, "cash"),
    invest = create(1, "投资", 0, "investment"),
    usd = create(1, "美元", 10000, "bank", "USD");
  const other = create(2, "不可见", 5000);
  await t.test("账户排序、默认账户按用户保存，新增排在最后，归档或删除后取消默认", () => {
    const ids = [cash.id, usd.id, invest.id, bank.id];
    const prefs = { ids, defaultAccounts: { expense: invest.id, income: bank.id } };
    save(1, "account-preferences", prefs);
    const saved = options(1);
    assert.equal(initialAccountId(saved, "expense"), invest.id);
    assert.equal(initialAccountId(saved, "income"), bank.id);
    assert.equal(initialAccountId(saved, "transfer"), saved.recentId);
    assert.deepEqual(saved.accounts.map(a => a.id), ids);
    assert.equal(options(2).defaultAccounts.income, null);
    assert.deepEqual(options(2).accounts.map(a => a.id), [other.id]);
    const report = summary(ledger(1), "2024-02", "2024-02-20");
    for (const snapshot of report.trend) assert.deepEqual(allocation(snapshot).map(a => a.id), ids);
    for (const invalid of [[...ids, other.id], [other.id, ...ids.slice(1)], [cash.id, ...ids.slice(0,3)], ids.slice(1)]) {
      assert.throws(() => save(1, "account-preferences", { ...prefs, ids: invalid }));
    }
    assert.throws(() => save(1, "account-preferences", { ids, defaultAccounts: {expense: cash.id, income:other.id} }));
    assert.equal(options(1).defaultAccounts.expense, invest.id);
    save(1, "accounts", { ...invest, archived:true }, invest.id);
    assert.equal(options(1).defaultAccounts.expense, null);
    assert.equal(options(1).defaultAccounts.income, bank.id);
    assert.throws(() => save(1, "account-preferences", prefs));
    save(1, "accounts", invest, invest.id);
    assert.equal(options(1).defaultAccounts.expense, null);
    const added = create(1, "临时账户", 0);
    assert.deepEqual(options(1).accounts.map(a => a.id), [...ids, added.id]);
    save(1, "account-preferences", {ids:[...ids, added.id], defaultAccounts:{expense:added.id,income:added.id}});
    assert.equal(options(1).defaultAccounts.income, added.id);
    remove(1, "accounts", added.id);
    assert.equal(options(1).defaultAccounts.income, null);
    assert.equal(options(1).defaultAccounts.expense, null);
    save(1, "account-preferences", {ids: [bank.id,cash.id,invest.id,usd.id], defaultAccounts:{expense:null,income:null}});
  });
  await t.test("快速记账和编辑器校验收支、同币种转账及跨币种到账金额", () => {
    const fields = { account: bank, amount: "12.30", received: "", rate: "" };
    assert.throws(() => entryAmounts({ ...fields, kind: "expense" }), /请选择分类/);
    const expense = entryAmounts({ ...fields, kind: "expense", categoryId: lunch.id });
    assert.equal(expense.amount, 1230);
    assert.equal(expense.rate, ONE);
    const transfer = { ...fields, kind: "transfer" as const };
    assert.throws(() => entryAmounts({ ...transfer, target: bank }), /不同账户/);
    assert.equal(entryAmounts({ ...transfer, target: cash }).received, 1230);
    assert.throws(() => entryAmounts({ ...transfer, target: usd }), /实际到账/);
    assert.equal(entryAmounts({ ...transfer, target: usd, received: "1.7" }).received, 170);
    const income = { ...fields, kind: "income" as const, account: usd, categoryId: wage.id };
    assert.throws(() => entryAmounts(income), /汇率/);
    assert.equal(entryAmounts({ ...income, rate: "7.123456" }).rate, 7123456);
  });
  await t.test("账户自动分配图标，编辑颜色不影响类型和币种", () => {
    assert.equal(bank.icon, "💳");
    assert.equal(cash.icon, "💵");
    assert.equal(invest.icon, "📈");
    const changed = save(1, "accounts", { ...cash, color: "#0d9e92" }, cash.id) as Account;
    assert.equal(changed.color, "#0d9e92");
    assert.equal(changed.icon, cash.icon);
    const unused = create(1, "误建", 5000);
    const edited = save(1, "accounts", { ...unused, kind: "wallet", currency: "USD" }, unused.id) as Account;
    assert.equal(edited.icon, "👛");
    assert.equal(edited.currency, "USD");
    assert.equal(remove(2, "accounts", unused.id), 0);
    assert.equal(remove(1, "accounts", unused.id), 1);
  });
  const template = {
    kind: "expense",
    date: "2024-02-29",
    time: "12:30",
    note: "午餐",
    amount: 2000,
    accountId: bank.id,
    categoryId: lunch.id,
  };
  const post = (patch: Record<string, unknown>) => save(1, "transactions", { ...template, ...patch }) as Entry;
  const total = (date = "2024-12-31") => balances(ledger(1), date).total;
  await t.test("月度卡片按日累计，跨年比较同期、整月和闰月时不计转账", () => {
    const rows = [
      post({ date: "2023-12-31", amount: 500 }),
      post({ date: "2023-12-02", kind: "income", categoryId: wage.id, amount: 1200 }),
      post({ date: "2023-12-02", kind: "transfer", toId: cash.id }),
      post({ date: "2023-12-02", amount: 300 }),
    ];
    const points = cumulativeTotals(rows, 31);
    assert.equal(points.length, 32);
    assert.deepEqual(points[0], { income: 0, expense: 0 });
    assert.deepEqual(points[2], { income: 1200, expense: 300 });
    assert.deepEqual(points[30], points[2]);
    assert.deepEqual(points[31], totals(rows));
    assert.deepEqual(previousTotals(rows, "2024-01", "2024-01-02"), points[2]);
    assert.deepEqual(previousTotals(rows, "2024-01", "2024-02-01"), points[31]);
    assert.equal(previousTotals(rows, "2024-01", "2024-01-01"), null);
    const leap = post({});
    assert.deepEqual(previousTotals([leap], "2024-03", "2024-03-31"), { expense: 2000, income: 0 });
    for (const e of [...rows, leap]) remove(1, "transactions", e.id);
  });
  await t.test("隔离账户、分类与交易，拒绝无效日期及金额", () => {
    for (const patch of [
      { accountId: other.id },
      { categoryId: options(2).categories[0].id },
      { amount: -1 },
      { amount: 1.1 },
      { date: "2024-02-31" },
      { date: "2022-02-01" },
      { kind: "transfer", toId: bank.id },
      { kind: "transfer", toId: other.id },
      { kind: "income" },
    ])
      assert.throws(() => post(patch));
    assert.equal(ledger(1).entries.length, 0);
  });
  await t.test("Daily 同一小时分别显示收支，排除转账，支出合计不受收入影响", () => {
    const expense = post({});
    const income = post({ kind: "income", categoryId: wage.id, time: "12:05" });
    const transfer = post({ kind: "transfer", toId: cash.id, time: "12:10" });
    const day = daily(1, template.date, template.date);
    assert.deepEqual(day.items.map(e => e.id), [income.id, expense.id]);
    assert.equal(day.totals[template.date], expense.cny);
    assert.deepEqual(daily(2, template.date, template.date).items, []);
    for (const e of [expense, income, transfer]) remove(1, "transactions", e.id);
  });
  await t.test("补记、修改、删除同步月度、年度、Daily 和余额", () => {
    const row = post({});
    post({ kind: "income", amount: 5000, categoryId: wage.id, date: "2023-12-31" });
    const feb = summary(ledger(1), "2024-02", "2024-05-01");
    assert.equal(feb.monthly.expense, 2000);
    assert.equal(feb.groups[0].category.id, parent.id);
    assert.deepEqual(feb.annual, { income: 0, expense: 2000 });
    assert.equal(feb.trend.at(-1)!.total, 173000);
    assert.equal(feb.trend.at(-2)!.total, 175000);
    assert.equal(daily(1, template.date, template.date).totals[template.date], 2000);
    assert.equal(remove(2, "transactions", row.id), 0);
    assert.throws(() => save(2, "transactions", template, row.id));
    save(1, "transactions", { ...template, date: "2024-03-01", amount: 3500 }, row.id);
    assert.equal(total("2024-02-29"), 175000);
    assert.equal(total(), 171500);
    assert.equal(daily(1, template.date, template.date).items.length, 0);
    remove(1, "transactions", row.id);
    assert.equal(total(), 175000);
  });
  await t.test("转账与跨币种实收，投资日末估值及后续资金变动", () => {
    const transfer = post({ kind: "transfer", toId: cash.id });
    assert.throws(() => remove(1, "accounts", bank.id));
    assert.throws(() => remove(1, "accounts", cash.id));
    assert.throws(() => save(1, "accounts", { ...cash, kind: "wallet" }, cash.id));
    assert.throws(() => save(1, "accounts", { ...cash, currency: "USD" }, cash.id));
    assert.equal(total(), 175000);
    assert.equal(balances(ledger(1), "2024-03-01").list.find((a) => a.account.id === cash.id)!.native, 2000);
    remove(1, "transactions", transfer.id);
    post({ kind: "transfer", toId: usd.id, amount: 7000, received: 1000 });
    post({ kind: "transfer", toId: invest.id, amount: 30000 });
    assert.equal(total(), 175000);
    save(1, "valuations", { accountId: invest.id, date: template.date, value: 32000 });
    assert.equal(total(), 177000);
    post({ kind: "transfer", accountId: invest.id, toId: cash.id, date: "2024-03-01", amount: 3000 });
    assert.equal(total(), 177000);
    assert.deepEqual(totals(ledger(1).entries), { expense: 0, income: 5000 });
  });
  await t.test("汇率更新不改写已保存的收支，导出只包含本人数据", async () => {
    post({ accountId: usd.id, amount: 100, rate: 7000000 });
    save(1, "rates", { date: "2024-03-01", currency: "USD", rate: 8000000 });
    assert.equal(total("2024-02-29"), 176300);
    assert.equal(total(), 187200);
    assert.equal(totals(ledger(1).entries).expense, 700);
    const recap = financialRecap(1, template.date);
    assert.equal(recap.items.length, 1); // 转账不计入收支
    assert.equal(recap.expense, 700);
    assert.equal(recap.trend.at(-1), 700);
    assert.equal(financialRecap(2, template.date).items.length, 0);
    assert.equal(financialRecap(1, "2023-12-31").income, 5000);
    save(1, "settings", { hidden: true });
    const masked = financialRecap(1, template.date);
    assert.equal(masked.items[0].amount, null);
    assert.equal(masked.expense, null);
    assert.deepEqual(masked.trend, []);
    assert.equal(daily(1, template.date, template.date).hidden, true);
    const view = await api.GET(new Request("http://localhost/api/m/finance/summary?month=2024-02"), {
      slug: ["summary"],
      user: { id: 1, username: "甲" },
    });
    const report = await view.json();
    assert.equal(report.monthly.expense, 700);
    assert.equal(report.yearExpenses[template.date], 700);
    assert.equal(report.assets.total, 176300);
    assert.equal(report.trend.length, 12);
    assert.equal(report.trend[0].key, "2023-03");
    const january = report.trend[10],
      february = report.trend[11];
    assert.equal(january.key, "2024-01");
    assert.equal(february.key, "2024-02");
    assert.equal(allocation(january).find((a) => a.id === usd.id)?.base, 70000);
    assert.equal(allocation(february).find((a) => a.id === usd.id)?.base, 76300);
    assert.equal(allocation(february).find((a) => a.id === invest.id)?.base, 32000);
    assert.equal(
      allocation(february).reduce((total, a) => total + a.base, 0),
      february.total
    );
    assert.ok(report.entries.every((e: Entry) => e.date.startsWith("2024-02")));
    const res = await api.GET(new Request("http://localhost/api/m/finance/export"), {
      slug: ["export"],
      user: { id: 1, username: "甲" },
    });
    const result = await res.text();
    assert.doesNotMatch(result, /不可见|passwordHash/);
    assert.equal(JSON.parse(result).transactions.length, 5);
    assert.match(res.headers.get("Content-Disposition")!, /attachment/);
  });
  await t.test("对账仅生成普通收支，余额一致不写入，编辑和删除同步更新余额", async () => {
    const a = create(1, "对账", 100000);
    const date = "2024-02-29";
    const match = (before: number, actual: number, uid = 1) =>
      save(uid, "reconcile", {
        before,
        actual,
        date,
        currency: a.currency,
        accountId: a.id,
        note: "核对钱包",
      }) as Entry;
    const balance = (day = date) => balances(ledger(1), day).list.find((b) => b.account.id === a.id)!.native;
    const rows = () => ledger(1).entries.filter((e) => e.accountId === a.id);
    const beforeTotals = totals(ledger(1).entries);
    const dailyBefore = daily(1, date, date).totals[date] ?? 0;
    assert.throws(() => match(100000, 98000, 2));
    match(100000, 100000);
    assert.equal(rows().length, 0);
    const expense = match(100000, 98000);
    assert.equal(expense.kind, "expense");
    assert.equal(expense.amount, 2000);
    assert.equal(expense.note, "核对钱包");
    assert.equal(expense.time, "23:59");
    assert.equal(balance(), 98000);
    assert.equal(balance("2024-02-28"), 100000);
    assert.equal(daily(1, date, date).totals[date], dailyBefore + 2000);
    assert.throws(() => match(100000, 98000));
    assert.equal(rows().length, 1);
    const income = match(98000, 101000);
    assert.equal(income.kind, "income");
    assert.equal(income.amount, 3000);
    assert.equal(balance(), 101000);
    assert.deepEqual(totals(ledger(1).entries), {
      expense: beforeTotals.expense + 2000,
      income: beforeTotals.income + 3000,
    });
    for (const row of [expense, income]) {
      const category = options(1).categories.find((c) => c.id === row.categoryId)!;
      assert.equal(category.name, "对账差额");
      assert.equal(category.kind, row.kind);
    }
    const res = await api.GET(new Request("http://localhost/api/m/finance/export"), {
      slug: ["export"],
      user: { id: 1, username: "甲" },
    });
    const exported = await res.json();
    assert.ok(!("reconciliations" in exported));
    assert.equal(exported.transactions.filter((e: Entry) => e.accountId === a.id).length, 2);
    remove(1, "transactions", income.id);
    save(1, "transactions", { ...expense, amount: 1500, categoryId: lunch.id }, expense.id);
    assert.equal(balance(), 98500);
    const backfill = post({ accountId: a.id, amount: 500 });
    assert.equal(balance(), 98000);
    remove(1, "transactions", backfill.id);
    remove(1, "transactions", expense.id);
    assert.equal(balance(), 100000);
    assert.equal(remove(1, "accounts", a.id), 1);
  });
  await t.test("分类排序仅接受本人同级的完整列表，新分类排在末尾，编辑不改变顺序", () => {
    const children = () => options(1).categories.filter((c) => c.parentId === parent.id);
    const ids = () => children().map((c) => c.id);
    const order = ids().reverse();
    const otherChild = options(2).categories.find((c) => c.parentId)!.id;
    const reorder = (ids: number[]) => save(1, "category-order", { ids });
    reorder(order);
    assert.deepEqual(ids(), order);
    for (const invalid of [
      [], order.slice(1), [order[1], ...order.slice(1)], [otherChild, ...order.slice(1)],
      [wage.id, ...order.slice(1)], [parent.id, ...order.slice(1)],
    ]) {
      assert.throws(() => reorder(invalid));
      assert.deepEqual(ids(), order);
    }
    save(1, "categories", { ...lunch, position: 0 }, lunch.id);
    assert.deepEqual(ids(), order);
    save(1, "categories", { ...lunch, name: "下午茶" });
    const added = children().at(-1)!;
    assert.equal(added.name, "下午茶");
    assert.throws(() => reorder(order));
    assert.equal(remove(1, "categories", added.id), 1);
    assert.deepEqual(ids(), order);
  });
  await t.test("删除子分类保留各月流水、余额和一级分类统计，拒绝跨用户或删除一级分类", () => {
    save(1, "categories", { ...lunch, name: "工作餐" });
    const child = options(1).categories.find((c) => c.name === "工作餐")!;
    const rows = [post({ categoryId: child.id }), post({ categoryId: child.id, date: "2023-03-05" })];
    const before = ledger(1);
    const balance = total();
    assert.equal(remove(2, "categories", child.id), 0);
    assert.throws(() => remove(1, "categories", parent.id));
    assert.deepEqual(ledger(1).entries, before.entries);
    assert.equal(remove(1, "categories", child.id), 1);
    const after = ledger(1);
    assert(!after.categories.some((c) => c.id === child.id));
    assert.deepEqual(after.entries, before.entries.map((e) =>
      e.categoryId === child.id ? { ...e, categoryId: parent.id } : e
    ));
    assert.equal(total(), balance);
    for (const row of rows) {
      const month = row.date.slice(0, 7);
      assert.deepEqual(summary(after, month, "2024-09-01").groups, summary(before, month, "2024-09-01").groups);
      remove(1, "transactions", row.id);
    }
  });
  await t.test("归档不抹掉历史，阻止归档和跨用户分类用于新账单", () => {
    const oldTotal = total();
    save(1, "categories", { ...parent, archived: true }, parent.id);
    assert.throws(() => post({}));
    assert.equal(summary(ledger(1), "2024-02", "2024-03-02").groups[0].value, 700);
    save(1, "accounts", { ...usd, archived: true }, usd.id);
    assert.throws(() => post({ kind: "transfer", toId: usd.id, received: 500 }));
    assert.throws(() => save(1, "accounts", { ...bank, opened: "2024-03-01" }, bank.id));
    assert.throws(() => save(1, "categories", { ...lunch, parentId: options(2).categories[0].id }));
    assert.equal(total(), oldTotal);
  });
  await t.test("外币按对账日汇率折算，月末对账保留后续变动，归档与投资账户不可对账", () => {
    const a = create(1, "外币", 10000, "wallet", "USD");
    const payload = { accountId: a.id, currency: "USD", before: 10000, actual: 9000, date: "2024-02-29" };
    post({ kind: "income", categoryId: wage.id, accountId: a.id, amount: 500, rate: 8 * ONE, date: "2024-03-01" });
    const row = save(1, "reconcile", payload) as Entry;
    assert.equal(row.cny, 7000);
    assert.equal(row.amount, 1000);
    const report = summary(ledger(1), "2024-02", "2024-03-01");
    assert.equal(report.assets.list.find((b) => b.account.id === a.id)?.native, 9000);
    assert.equal(report.current.list.find((b) => b.account.id === a.id)?.native, 9500);
    assert.equal(report.groups.find((g) => g.category.name === "对账差额")?.value, 7000);
    assert.equal(options(1).categories.filter((c) => c.kind === "expense" && c.name === "对账差额").length, 1);
    assert.throws(() => save(1, "reconcile", { ...payload, accountId: usd.id }), /未归档/);
    assert.throws(() => save(1, "reconcile", { ...payload, accountId: invest.id }), /普通账户/);
    assert.throws(() => save(1, "reconcile", { ...payload, actual: 0, date: "2022-12-31" }), /开始日期/);
    assert.throws(() => save(1, "reconcile", { ...payload, actual: 0, date: "2099-12-31" }), /日期/);
  });
});
