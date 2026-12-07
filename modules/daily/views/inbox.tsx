// 任务池：想到就丢进来，需要时再“加入今天”
import { Card } from "@/core/ui";
import { AddTaskForm, InboxTaskList } from "../client/tasks";
import { listInbox, listUpcoming } from "../data";

export function InboxView({ userId }: { userId: number }) {
  const inbox = listInbox(userId);
  const upcoming = listUpcoming(userId);

  return (
    <div className="space-y-6">
      <Card className="space-y-4">
        <h2 className="font-medium">任务池 · {inbox.length}</h2>
        <AddTaskForm plannedDate={null} placeholder="想到要做的事，先记在这里…" />
        <InboxTaskList tasks={inbox} empty="任务池是空的" />
      </Card>
      {upcoming.length > 0 && (
        <Card className="space-y-2">
          <h2 className="font-medium">已安排到以后</h2>
          <InboxTaskList tasks={upcoming} showDate empty="" />
        </Card>
      )}
    </div>
  );
}
