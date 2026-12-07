// 随手记时间线 + 搜索
import { Card } from "@/core/ui";
import { MemoComposer, MemoTimeline } from "../client/memos";
import { listMemos, MEMO_PAGE_SIZE } from "../data";

export function MemosView({ userId }: { userId: number }) {
  const memos = listMemos(userId);
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card>
        <MemoComposer />
      </Card>
      <MemoTimeline initial={memos} pageSize={MEMO_PAGE_SIZE} />
    </div>
  );
}
