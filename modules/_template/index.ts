// 模块描述：平台通过这个对象认识本模块（导航名称、图标、页面、接口）
import { Puzzle } from "lucide-react";
import { defineModule } from "@/core/module-types";
import { api } from "./api";
import { Page } from "./pages";

export default defineModule({
  id: "template_module",
  name: "模板模块",
  icon: Puzzle, // 换图标：https://lucide.dev/icons ，从 lucide-react 导入
  description: "新模块的示例：增删一个简单列表",
  Page,
  api,
});
