// 本模块的数据表。规则：表名以「模块id_」开头，并带 user_id（为以后多用户做准备）。
// 修改后运行 npm run db:push 同步到数据库。
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { users } from "../../core/db/schema"; // 这里用相对路径，drizzle-kit 不认识 @/ 别名

export const templateModuleItems = sqliteTable("template_module_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});
