import { BookOpenCheck } from "lucide-react";
import { defineModule } from "@/core/module-types";
import { Page } from "./page";

export default defineModule({
  id: "review",
  name: "Review",
  icon: BookOpenCheck,
  description: "回顾一周、一月或一年的时间、生活与收支",
  Page,
});
