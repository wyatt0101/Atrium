// 「Daily」模块的页面入口：按 slug 分发到各个视图
//   /m/daily                  日历（本月）+ 任务池
//   /m/daily/month/<YYYY-MM>  日历（指定月份）
//   /m/daily/day/<YYYY-MM-DD> 某一天：任务方块 + 时刻表
//   /m/daily/inbox            （旧地址）任务池已合并进日历页右侧
//   /m/daily/memos            Moments（随手记）时间线
import { notFound, redirect } from "next/navigation";
import type { ModuleContext } from "@/core/module-types";
import { isDateString, isMonthString, monthOf, today } from "./date";
import { CalendarView } from "./views/calendar";
import { DayView } from "./views/day";
import { MemosView } from "./views/memos";

// 不显示模块标题和标签页：日历的吸顶“YYYY年M月”就是标题；Moments 的入口在侧边栏和首页
export function Page({ slug, user }: ModuleContext) {
  const t = today();
  switch (slug[0] ?? "") {
    case "":
      return <CalendarView userId={user.id} month={monthOf(t)} today={t} />;
    case "month":
      if (!isMonthString(slug[1])) notFound();
      return <CalendarView userId={user.id} month={slug[1]} today={t} />;
    case "day":
      if (!isDateString(slug[1])) notFound();
      return <DayView userId={user.id} date={slug[1]} />;
    case "review": // 旧地址：总结已合并进每天的页面
      redirect(`/m/daily/day/${isDateString(slug[1]) ? slug[1] : t}`);
    case "inbox": // 旧地址：任务池已合并进日历页
      redirect("/m/daily");
    case "memos":
      return <MemosView userId={user.id} />;
    default:
      notFound();
  }
}
