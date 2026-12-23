// 随手记（Moments）总览：所有记录按时间排成时间线，可以直接写、搜索、编辑、删除
import { PageHeader } from "@/core/ui";
import { MemoJournal } from "../client/memos";
import { listMemos, MEMO_PAGE_SIZE, memoStats } from "../data";

export function MemosView({ userId }: { userId: number }) {
  const initial = listMemos(userId);
  const stats = memoStats(userId);
  const favorites = initial.filter((m) => m.favorite);
  return (
    <>
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Moments" description="随时记下的想法，按时间排成一条线" />
      </div>
      <MemoJournal
        initial={initial}
        initialFavorites={favorites.length === stats.favorites ? favorites : listMemos(userId, { favorites: true })}
        pageSize={MEMO_PAGE_SIZE}
        stats={stats}
      />
    </>
  );
}
