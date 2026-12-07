// 「Daily」模块：任务计划 + 计时（参考 Super Productivity）、随手记（参考 Memos）、每日总结
import { CalendarCheck } from "lucide-react";
import { defineModule } from "@/core/module-types";
import { api } from "./api";
import { Page } from "./pages";

export default defineModule({
  id: "daily",
  name: "Daily",
  icon: CalendarCheck,
  description: "今日计划、计时、随手记和每日总结",
  Page,
  api,
});
