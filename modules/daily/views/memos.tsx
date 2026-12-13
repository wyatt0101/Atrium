// 随手记总览：所有记录按时间排成时间线，可以直接写、搜索、编辑、删除
import { MemoJournal } from "../client/memos";
import { listMemos, MEMO_PAGE_SIZE, memoStats } from "../data";

export function MemosView({ userId }: { userId: number }) {
  return <MemoJournal initial={listMemos(userId)} pageSize={MEMO_PAGE_SIZE} stats={memoStats(userId)} />;
}
