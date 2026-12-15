// 「Daily」模块：任务计划 + 计时（参考 Super Productivity）、随手记（参考 Memos）、每日总结
import { CalendarCheck, Feather } from "lucide-react";
import { defineModule } from "@/core/module-types";
import { api } from "./api";
import { Page } from "./pages";

export default defineModule({
  id: "daily",
  name: "Daily",
  icon: CalendarCheck,
  description: "月历、每日计划、时刻表与计时",
  // 随手记（Moments）的数据属于 daily，但在侧边栏和首页单独显示一个入口
  entries: [{ path: "memos", name: "Moments", icon: Feather, description: "随时记下想法，按时间线回顾" }],
  Page,
  api,
});
