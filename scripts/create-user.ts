// 用法：npm run create-user -- <用户名>
// 创建账号；如果用户名已存在则重置密码。密码在终端里输入（不显示）。
import { stdin, stdout } from "node:process";
import readline from "node:readline";
import { eq } from "drizzle-orm";
import { hashPassword } from "@/core/auth/password";
import { db } from "@/core/db/client";
import { users } from "@/core/db/schema";

function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: stdin, output: stdout, terminal: true });
    // 输入时不回显字符
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s) => {
      if (s.includes(question)) stdout.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      stdout.write("\n");
      resolve(answer);
    });
  });
}

async function main() {
  const username = process.argv[2]?.trim();
  if (!username) {
    console.error("用法：npm run create-user -- <用户名>");
    process.exit(1);
  }

  // 也支持通过环境变量传密码（方便脚本化），否则交互输入
  const password = process.env.NEW_PASSWORD ?? (await askHidden("密码："));
  if (password.length < 8) {
    console.error("密码至少 8 位");
    process.exit(1);
  }
  if (!process.env.NEW_PASSWORD && (await askHidden("再输入一次：")) !== password) {
    console.error("两次输入不一致");
    process.exit(1);
  }

  const passwordHash = await hashPassword(password);
  const existing = db.select().from(users).where(eq(users.username, username)).get();
  if (existing) {
    db.update(users).set({ passwordHash }).where(eq(users.id, existing.id)).run();
    console.log(`✔ 已重置 ${username} 的密码`);
  } else {
    db.insert(users).values({ username, passwordHash }).run();
    console.log(`✔ 已创建用户 ${username}`);
  }
}

main().catch((err) => {
  if (String(err).includes("no such table")) {
    console.error("数据表还不存在，请先运行：npm run db:push");
  } else {
    console.error(err);
  }
  process.exit(1);
});
