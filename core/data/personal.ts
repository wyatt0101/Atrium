import { withMentions, withTaskMentions } from "./mentions";
import { count, desc, eq } from "drizzle-orm";
import { db } from "@/core/db/client";
import { dailyMemos, dailyReviews, dailyTasks, dailyTimeEntries } from "@/modules/daily/schema";
import { withImages, publishedFiles } from "@/modules/daily/images";
import { libraryCount } from "@/modules/library/api";
import { transactions } from "@/modules/finance/schema";

export function personalCounts(userId: number) {
  const rows = (table: typeof dailyMemos | typeof dailyTasks | typeof dailyReviews | typeof transactions) =>
    db.select({ n: count() }).from(table).where(eq(table.userId, userId)).get()!.n;
  return {
    tasks: rows(dailyTasks),
    reviews: rows(dailyReviews),
    moments: rows(dailyMemos),
    finance: rows(transactions),
    library: libraryCount(userId),
  };
}

// 个人导出不受页面分页和搜索上限影响。Finance 复用模块已有的导出接口。
export function personalExport(userId: number, resource: "moments" | "daily") {
  const meta = { version: 1, module: resource, exportedAt: new Date().toISOString() };
  if (resource === "moments") {
    const moments = db
      .select()
      .from(dailyMemos)
      .where(eq(dailyMemos.userId, userId))
      .orderBy(desc(dailyMemos.date), desc(dailyMemos.minute), desc(dailyMemos.id))
      .all();
    const paths = new Map(publishedFiles(db.$client, userId).map((f) => [f.id, f]));
    return {
      ...meta,
      version: 3,
      moments: withMentions(db.$client, userId, withImages(userId, moments, true), true).map((m) => ({
        ...m,
        images: m.images.map((image) => {
          const file = paths.get(image.id)!;
          return { ...image, path: "uploads/" + file.path, sha256: file.sha256 };
        }),
      })),
    };
  }
  return db.transaction((tx) => ({
    ...meta,
    tasks: withTaskMentions(db.$client, userId, tx.select().from(dailyTasks).where(eq(dailyTasks.userId, userId)).all(), true),
    reviews: tx.select().from(dailyReviews).where(eq(dailyReviews.userId, userId)).all(),
    timeEntries: tx.select().from(dailyTimeEntries).where(eq(dailyTimeEntries.userId, userId)).all(),
  }));
}
