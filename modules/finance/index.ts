import { Wallet } from "lucide-react";
import { defineModule } from "@/core/module-types";
import { api } from "./api";
import { Page } from "./pages";
export default defineModule({
  id: "finance",
  name: "Finance",
  icon: Wallet,
  description: "收支、账户余额与资产变化",
  Page,
  api,
});
