// 「Daily」模块的页面入口：按 slug 分发到各个视图
//   /m/daily                  日历（本月）
//   /m/daily/month/<YYYY-MM>  日历（指定月份）
//   /m/daily/week/<YYYY-MM-DD> 指定日期所在周
//   /m/daily/memos/photos 照片墙，支持 month 和 page 查询参数
//   /m/daily/day/<YYYY-MM-DD> 某一天：任务方块 + 时刻表
//   /m/daily/inbox            （旧地址）转到日历
//   /m/daily/memos            Moments（随手记）时间线
import { notFound, redirect } from "next/navigation";
import type { ModulePageContext } from "@/core/module-types";
import { isDateString, isMonthString, monthOf, today } from "./date";
import { CalendarView } from "./views/calendar";
import { WeekView } from "./views/week";
import { DayView } from "./views/day";
import { PhotoWall } from "./client/photo-wall";
import { photoArchive } from "./images";
import { isMood, parseCategories } from "./memo-category";
import { MemosView } from "./views/memos";

// 不显示模块标题和标签页：日历的吸顶“YYYY年M月”就是标题；Moments 的入口在侧边栏和首页
export async function Page({ slug, user, searchParams }: ModulePageContext) {
  const t = today();
  switch (slug[0] ?? "") {
    case "":
      return <CalendarView userId={user.id} month={monthOf(t)} today={t} />;
    case "month":
      if (!isMonthString(slug[1])) notFound();
      return <CalendarView userId={user.id} month={slug[1]} today={t} />;
    case "week":
      if (slug.length > 2 || (slug[1] && !isDateString(slug[1]))) notFound();
      return <WeekView userId={user.id} date={slug[1] ?? t} today={t} />;
    case "day":
      if (!isDateString(slug[1])) notFound();
      return <DayView userId={user.id} date={slug[1]} fromWeek={slug[2] === "week"} />;
    case "review": // 旧地址：总结已合并进每天的页面
      redirect(`/m/daily/day/${isDateString(slug[1]) ? slug[1] : t}`);
    case "inbox": // 旧地址：转到日历
      redirect("/m/daily");
    case "memos":
      if (slug[1] === "photos") {
        const query = await searchParams;
        const month = query.month ?? "all";
        const page = Number(query.page ?? 1);
        if (
          slug.length > 2 ||
          Array.isArray(query.page) ||
          (month !== "all" && !isMonthString(month)) ||
          !Number.isSafeInteger(page) ||
          page < 1 ||
          page > 1000000
        )
          notFound();
        return <PhotoWall {...photoArchive(user.id, month, page)} month={month} page={page} />;
      }
      const { item, category, mood, moment } = await searchParams;
      // 兼容旧的多选链接，保留最后一次选择。
      const categories = parseCategories(Array.isArray(category) ? category.slice(-1) : category ?? []);
      if (!categories) notFound();
      if (mood !== undefined && (!isMood(mood) || !categories.includes("mood"))) notFound();
      const target = typeof moment === "string" && !item && !categories.length ? Number(moment) : 0;
      return <MemosView moment={Number.isSafeInteger(target) && target > 0 ? target : undefined} mood={mood} categories={categories} userId={user.id} item={typeof item === "string" ? item : undefined} />;
    default:
      notFound();
  }
}
