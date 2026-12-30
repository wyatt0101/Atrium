import { templates, withSlots } from "@/modules/daily/schedule";
import { withMentions, withTaskMentions } from "./mentions";
import { count, desc, eq } from "drizzle-orm";
import { db } from "@/core/db/client";
import { dailyMemos, dailyReviews, dailyTasks, dailyTimeEntries } from "@/modules/daily/schema";
import { withImages, publishedFiles } from "@/modules/daily/images";
import { folders, entries as notes } from "@/modules/notes/schema";
import { libraryCount } from "@/modules/library/api";
import { transactions } from "@/modules/finance/schema";


export function personalCounts(userId: number) {
  const rows = (table: typeof dailyMemos | typeof dailyTasks | typeof dailyReviews | typeof transactions | typeof folders | typeof notes) =>
    db.select({ n: count() }).from(table).where(eq(table.userId, userId)).get()!.n;
  return {
    tasks: rows(dailyTasks),
    reviews: rows(dailyReviews),
    moments: rows(dailyMemos),
    notes: rows(notes),
    folders: rows(folders),
    finance: rows(transactions),
    library: libraryCount(userId),
  };
}

// 个人导出不受页面分页和搜索上限影响。Finance 复用模块已有的导出接口。
export function personalExport(userId: number, resource: "moments" | "daily" | "notes") {
  const meta = { version: 1, module: resource, exportedAt: new Date().toISOString() };
  if (resource === "moments" || resource === "notes") {
    const table = resource === "notes" ? notes : dailyMemos;
    const moments = db.select().from(table).where(eq(table.userId, userId))
      .orderBy(desc(table.date), desc(table.minute), desc(table.id)).all();
    const paths = new Map(publishedFiles(db.$client, userId).map((f) => [f.id, f]));
    const directories = db.select().from(folders).where(eq(folders.userId, userId)).all();
    const entries = withMentions(db.$client, userId, withImages(userId, moments, true, resource === "notes"), true, resource === "notes" ? "note" : "memo").map(m => ({
      ...m,
      images: m.images.map(image => {
        const file = paths.get(image.id)!;
        return { ...image, path: "uploads/" + file.path, sha256: file.sha256 };
      }),
    }));
    return resource === "notes"
      ? { ...meta, version: 2, folders: directories, notes: entries }
      : { ...meta, version: 5, moments: entries };
  }
  return db.transaction((tx) => ({
    ...meta,
    version: 2,
    quickTasks: templates(userId),
    tasks: withSlots(userId, withTaskMentions(db.$client, userId, tx.select().from(dailyTasks).where(eq(dailyTasks.userId, userId)).all(), true)),
    reviews: tx.select().from(dailyReviews).where(eq(dailyReviews.userId, userId)).all(),
    timeEntries: tx.select().from(dailyTimeEntries).where(eq(dailyTimeEntries.userId, userId)).all(),
  }));
}
