import { STEP } from "./slots";
import { changeSlot, manageTemplate, ScheduleError } from "./schedule";
import { NotesError } from "../notes/data";
import { isMood, parseCategories, validMoods } from "./memo-category";
import { MentionError } from "@/core/data/mentions";
// 「Daily」模块的接口：/api/m/daily/<资源>/...
// 平台已经做好登录校验，ctx.user 就是当前用户。
import type { ModuleApiHandler, PlatformModule } from "@/core/module-types";
import {
  createMemo,
  createTask,
  deleteMemo,
  deleteTask,
  getDaySummary,
  getMonthSummary,
  listDayTasks,
  listInbox,
  listMemos,
  type MemoCursor,
  type MemoPatch,
  saveReflection,
  updateMemo,
  updateTask,
  type TaskPatch,
} from "./data";
import { imageIds, ImageError } from "./images";
import { imageApi } from "./image-api";
import { DAY_MINUTES, isDateString, isMinute, isMonthString, today } from "./date";

const bad = (error: string) => Response.json({ error }, { status: 400 });
const notFound = () => Response.json({ error: "找不到" }, { status: 404 });
const noContent = () => new Response(null, { status: 204 });

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const body = await req.json().catch(() => null);
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

function parseId(s: string | undefined) {
  const id = Number(s);
  return Number.isInteger(id) && id > 0 ? id : null;
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** 随手记翻页位置 "YYYY-MM-DD_分钟_id" → MemoCursor */
function parseCursor(s: string | null): MemoCursor | undefined {
  const [date, minute, id] = (s ?? "").split("_");
  const m = Number(minute);
  const i = parseId(id);
  return isDateString(date) && isMinute(m) && i ? { date, minute: m, id: i } : undefined;
}

// ── GET ──
const GET: ModuleApiHandler = (req, { slug, user }) => {
  const params = new URL(req.url).searchParams;
  switch (slug[0]) {
    case "tasks": {
      // ?inbox=1 → 任务池；否则 ?date=YYYY-MM-DD（默认今天）
      if (params.get("inbox")) return Response.json(listInbox(user.id));
      const date = params.get("date") ?? today();
      if (!isDateString(date)) return bad("date 格式应为 YYYY-MM-DD");
      return Response.json(listDayTasks(user.id, date));
    }
    case "memos": {
      const categories = parseCategories(params.getAll("category"));
      if (!categories) return bad("无效的分类");
      const mood = params.get("mood") ?? undefined;
      if (mood !== undefined && (!isMood(mood) || !categories.includes("mood"))) return bad("无效的心情");
      // ?q=关键词 搜索；?before=YYYY-MM-DD_分钟_id 加载更早的一页
      return Response.json(
        listMemos(user.id, {
          categories,
          mood,
          item: params.get("item") || undefined,
          q: params.get("q")?.trim() || undefined,
          before: parseCursor(params.get("before")),
          favorites: params.get("favorites") === "1",
        }),
      );
    }
    case "calendar": {
      // GET /api/m/daily/calendar/<YYYY-MM> → 日历网格里每天的统计
      const month = slug[1];
      if (!isMonthString(month)) return bad("month 格式应为 YYYY-MM");
      return Response.json(getMonthSummary(user.id, month));
    }
    case "review": {
      const date = slug[1] ?? today();
      if (!isDateString(date)) return bad("date 格式应为 YYYY-MM-DD");
      return Response.json(getDaySummary(user.id, date));
    }
  }
  return notFound();
};

// ── POST ──
const POST: ModuleApiHandler = async (req, { slug, user }) => {
  const body = await readBody(req);
  switch (slug[0]) {
    case "quick-tasks": return Response.json(manageTemplate(user.id, body));
    case "slots": return Response.json(changeSlot(user.id, body));
    case "tasks": {
      // body: { title, plannedDate?: "YYYY-MM-DD" | null }
      const title = text(body.title);
      if (!title) return bad("title 不能为空");
      const plannedDate = body.plannedDate ?? null;
      if (plannedDate !== null && !isDateString(plannedDate)) return bad("plannedDate 格式应为 YYYY-MM-DD");
      return Response.json(createTask(user.id, title, plannedDate, body.mentions), { status: 201 });
    }
    case "memos": {
      // body: { content, date?: "YYYY-MM-DD", minute?: 0~1439 }，不传就是此刻
      const categories = parseCategories("categories" in body ? body.categories : "category" in body ? body.category : []);
      if (!categories) return bad("无效的分类");
      const moods = body.moods === undefined ? [] : body.moods;
      if (!validMoods(moods) || (moods.length && !categories.includes("mood"))) return bad("无效的心情");
      const content = text(body.content);
      const ids = imageIds(body.imageIds);
      if (body.date !== undefined && !isDateString(body.date)) return bad("date 格式应为 YYYY-MM-DD");
      if (body.minute !== undefined && !isMinute(body.minute)) return bad("minute 应为 0~1439 的整数");
      return Response.json(
        createMemo(user.id, {
          title: body.title, folderId: body.folderId,
          content,
          categories,
          moods,
          mentions: body.mentions,
          imageIds: ids,
          date: body.date,
          minute: body.minute,
        }),
        { status: 201 },
      );
    }
  }
  return notFound();
};

// ── PATCH ──
const PATCH: ModuleApiHandler = async (req, { slug, user }) => {
  const id = parseId(slug[1]);
  if (!id) return bad("缺少 id");
  const body = await readBody(req);
  switch (slug[0]) {
    case "tasks": {
      // body 可包含：title、plannedDate（null=放回任务池）、status
      const patch: TaskPatch = {};
      if ("remark" in body) patch.remark = body.remark;
      if ("title" in body) {
        const title = text(body.title);
        if (!title) return bad("title 不能为空");
        patch.title = title;
        patch.mentions = body.mentions;
      }
      if ("plannedDate" in body) {
        if (body.plannedDate !== null && !isDateString(body.plannedDate))
          return bad("plannedDate 格式应为 YYYY-MM-DD");
        patch.plannedDate = body.plannedDate;
      }
      if ("scheduledStart" in body) {
        const v = body.scheduledStart;
        if (v !== null && !(Number.isInteger(v) && (v as number) >= 0 && (v as number) < DAY_MINUTES)) {
          return bad("scheduledStart 应为 0~1439 的整数或 null");
        }
        patch.scheduledStart = v as number | null;
      }
      if ("durationMin" in body) {
        const v = body.durationMin;
        if (!(Number.isInteger(v) && (v as number) >= STEP && (v as number) <= DAY_MINUTES))
          return bad(`durationMin 应为 ${STEP}~${DAY_MINUTES} 的整数`);
        patch.durationMin = v as number;
      }
      if ("status" in body) {
        if (body.status !== "todo" && body.status !== "done") return bad("status 只能是 todo 或 done");
        patch.status = body.status;
      }
      const task = updateTask(user.id, id, patch);
      return task ? Response.json(task) : notFound();
    }
    case "memos": {
      const patch: MemoPatch = { title: body.title, folderId: body.folderId, imageIds: imageIds(body.imageIds) };
      if ("categories" in body || "category" in body) {
        const categories = parseCategories("categories" in body ? body.categories : body.category);
        if (!categories) return bad("无效的分类");
        patch.categories = categories;
      }
      if ("moods" in body) {
        if (!validMoods(body.moods) || (body.moods.length && !patch.categories?.includes("mood")))
          return bad("无效的心情");
        patch.moods = body.moods;
      }
      if ("favorite" in body) {
        if (typeof body.favorite !== "boolean") return bad("收藏状态必须是布尔值");
        patch.favorite = body.favorite;
      }
      if ("content" in body) {
        patch.content = text(body.content);
        patch.mentions = body.mentions;
        if (typeof body.content !== "string") return bad("文字格式错误");
      }
      if ("minute" in body) {
        if (!isMinute(body.minute)) return bad("minute 应为 0~1439 的整数");
        patch.minute = body.minute;
      }
      const memo = updateMemo(user.id, id, patch);
      return memo ? Response.json(memo) : notFound();
    }
  }
  return notFound();
};

// ── PUT ──
const PUT: ModuleApiHandler = async (req, { slug, user }) => {
  if (slug[0] === "review") {
    // PUT /api/m/daily/review/<date>  body: { reflection }
    const date = slug[1];
    if (!isDateString(date)) return bad("date 格式应为 YYYY-MM-DD");
    const body = await readBody(req);
    saveReflection(user.id, date, typeof body.reflection === "string" ? body.reflection : "");
    return noContent();
  }
  return notFound();
};

// ── DELETE ──
const DELETE: ModuleApiHandler = (_req, { slug, user }) => {
  const id = parseId(slug[1]);
  if (!id) return bad("缺少 id");
  if (slug[0] === "tasks") return deleteTask(user.id, id) ? noContent() : notFound();
  if (slug[0] === "memos") return deleteMemo(user.id, id) ? noContent() : notFound();
  return notFound();
};

function handle(handler: ModuleApiHandler): ModuleApiHandler {
  return async (req, ctx) => {
    try {
      if (ctx.slug[0] === "memo-images") return await imageApi(req, ctx.user.id, ctx.slug);
      return await handler(req, ctx);
    } catch (error) {
      if (error instanceof ScheduleError || error instanceof NotesError || error instanceof MentionError) return bad(error.message);
      if (error instanceof ImageError) return Response.json({ error: error.message }, { status: error.status });
      if (ctx.slug[0] === "memo-images") {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ENOENT") return notFound();
        if (code === "ENOSPC") return Response.json({ error: "服务器存储空间不足" }, { status: 507 });
      }
      throw error;
    }
  };
}
export const api: PlatformModule["api"] = {
  GET: handle(GET),
  POST: handle(POST),
  PATCH: handle(PATCH),
  PUT: handle(PUT),
  DELETE: handle(DELETE),
};
