import { db } from "@/core/db/client";
import { itemTitle } from "@/core/data/mentions";
import { notFound } from "next/navigation";
// 随手记（Moments）总览：所有记录按时间排成时间线，可以直接写、搜索、编辑、删除
import Link from "next/link";
import { Images } from "lucide-react";
import { PageHeader } from "@/core/ui";
import { MemoJournal } from "../client/memos";
import { listMemos, MEMO_PAGE_SIZE, memoStats } from "../data";

export function MemosView({ userId, item }: { userId: number; item?: string }) {
  const title = item && itemTitle(db.$client, userId, item);
  if (item && !title) notFound();
  const initial = listMemos(userId, { item });
  const stats = memoStats(userId, item);
  const favorites = initial.filter((m) => m.favorite);
  return (
    <>
      <div className="mx-auto max-w-3xl">
        <PageHeader
          title="Moments"
          description="随时记下的想法，按时间排成一条线"
          actions={
            <Link
              href="/m/daily/memos/photos"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2.5 text-sm font-medium shadow-card transition hover:text-primary active:scale-95"
            >
              <Images size={17} />
              照片墙
            </Link>
          }
        />
      </div>
      {title && (
        <Link
          href="/m/daily/memos"
          className="mx-auto mb-3 flex max-w-3xl gap-2 rounded-xl bg-primary/10 p-3 text-primary text-sm"
        >
          <span className="truncate">@{title}</span>
          <span className="ml-auto shrink-0">查看所有 Moments ×</span>
        </Link>
      )}
      <MemoJournal
        key={item || "all"}
        item={item}
        initial={initial}
        initialFavorites={
          favorites.length === stats.favorites ? favorites : listMemos(userId, { favorites: true, item })
        }
        pageSize={MEMO_PAGE_SIZE}
        stats={stats}
      />
    </>
  );
}
