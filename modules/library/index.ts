import { Library } from "lucide-react";
import { defineModule } from "@/core/module-types";
import { Page } from "./pages";
import { api } from "./api";
export default defineModule({
  id: "library",
  name: "Library",
  icon: Library,
  description: "电影、电视剧与书籍收藏",
  Page,
  api,
});
