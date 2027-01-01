// 模块契约：每个功能模块都导出一个符合 PlatformModule 的对象，
// 再在 modules.config.ts 里登记，平台就会自动把它接入导航、页面和接口。
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export type User = { id: number; username: string };

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ModuleContext {
  /** URL 中模块 id 之后的部分，例如 /m/budget/items/3 → ["items", "3"] */
  slug: string[];
  /** 当前登录用户（平台已完成登录校验） */
  user: User;
}

export type ModulePageContext = ModuleContext & {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export type ModuleApiHandler = (req: Request, ctx: ModuleContext) => Response | Promise<Response>;

export interface ModuleEntry {
  /** 相对模块的路径，例如 "memos" → /m/<id>/memos */
  path: string;
  name: string;
  icon: LucideIcon;
  description?: string;
}

export interface PlatformModule {
  /** 唯一 id：用于 URL（/m/<id>、/api/m/<id>）和数据表名前缀 */
  id: string;
  /** 导航栏显示的名字 */
  name: string;
  /** 图标，从 lucide-react 导入，例如 import { Wallet } from "lucide-react" */
  icon: LucideIcon;
  /** 首页卡片上的一句话介绍 */
  description?: string;
  /** 额外的入口：侧边栏和首页各多显示一项，指向 /m/<id>/<path>（例如 daily 的 Moments） */
  entries?: ModuleEntry[];
  /** 在模块内切换页面时保持挂载的布局 */
  Layout?: (props: { user: User; children: ReactNode }) => ReactNode;
  /** 模块页面，访问 /m/<id>/... 时渲染 */
  Page: (props: ModulePageContext) => ReactNode | Promise<ReactNode>;
  /** 模块接口，访问 /api/m/<id>/... 时按请求方法调用 */
  api?: Partial<Record<HttpMethod, ModuleApiHandler>>;
}

/** 只是为了获得类型提示的辅助函数 */
export function defineModule(mod: PlatformModule): PlatformModule {
  return mod;
}
