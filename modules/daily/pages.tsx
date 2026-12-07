// 「每日」模块的页面入口：按 slug 分发到各个视图，顶部是模块内的标签页
//   /m/daily                  日历（本月）
//   /m/daily/month/<YYYY-MM>  日历（指定月份）
//   /m/daily/day/<YYYY-MM-DD> 某一天：任务方块 + 时刻表 + 随手记 + 复盘
//   /m/daily/inbox            任务池
//   /m/daily/memos            随手记时间线
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cn, PageHeader } from "@/core/ui";
import type { ModuleContext } from "@/core/module-types";
import { formatDateLabel, isDateString, isMonthString, monthOf, today } from "./date";
import { CalendarView } from "./views/calendar";
import { DayView } from "./views/day";
import { InboxView } from "./views/inbox";
import { MemosView } from "./views/memos";

const TABS = [
  { key: "calendar", label: "日历", href: "/m/daily" },
  { key: "inbox", label: "任务池", href: "/m/daily/inbox" },
  { key: "memos", label: "随手记", href: "/m/daily/memos" },
];

export function Page({ slug, user }: ModuleContext) {
  const t = today();
  let tab = "calendar";
  let content;
  switch (slug[0] ?? "") {
    case "":
      content = <CalendarView userId={user.id} month={monthOf(t)} today={t} />;
      break;
    case "month":
      if (!isMonthString(slug[1])) notFound();
      content = <CalendarView userId={user.id} month={slug[1]} today={t} />;
      break;
    case "day":
      if (!isDateString(slug[1])) notFound();
      content = <DayView userId={user.id} date={slug[1]} />;
      break;
    case "review": // 旧地址：总结已合并进每天的页面
      redirect(`/m/daily/day/${isDateString(slug[1]) ? slug[1] : t}`);
    case "inbox":
      tab = "inbox";
      content = <InboxView userId={user.id} />;
      break;
    case "memos":
      tab = "memos";
      content = <MemosView userId={user.id} />;
      break;
    default:
      notFound();
  }

  return (
    <>
      <PageHeader title="每日" description={formatDateLabel(t)} />
      <nav className="mb-6 inline-flex gap-1 rounded-xl bg-surface-2 p-1">
        {TABS.map((x) => (
          <Link
            key={x.key}
            href={x.href}
            className={cn(
              "rounded-lg px-4 py-1.5 text-sm transition",
              x.key === tab ? "bg-surface font-medium text-foreground shadow-sm" : "text-muted hover:text-foreground",
            )}
          >
            {x.label}
          </Link>
        ))}
      </nav>
      {content}
    </>
  );
}
