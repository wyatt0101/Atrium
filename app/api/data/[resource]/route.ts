import { getCurrentUser } from "@/core/auth/current-user";
import { BackupError, prepareDownload } from "@/core/data/backups";
import { personalExport } from "@/core/data/personal";
import { mayDownload } from "@/core/finance/pin";
import { shanghai } from "@/core/finance/model";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
};

export const POST = GET;

export async function GET(request: Request, { params }: RouteContext<"/api/data/[resource]">) {
  const fail = (message: string, status: number) =>
    new Response(message, {
      status,
      headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" },
    });
  const user = await getCurrentUser();
  if (!user) return fail("请重新登录", 401);
  const site = request.headers.get("Sec-Fetch-Site");
  if (site && site !== "same-origin" && site !== "none") return fail("请从 Atrium 数据管理页下载", 403);
  const { resource } = await params;
  const { date, time } = shanghai();
  try {
    if (resource === "daily" || resource === "moments") {
      return Response.json(personalExport(user.id, resource), {
        headers: { ...headers, "Content-Disposition": `attachment; filename="${resource}-${date}.json"` },
      });
    }
    if (resource !== "backup" && resource !== "history") return fail("找不到导出项", 404);
    if (!(await mayDownload(request, user.id))) return fail("请先输入 Finance 密码", 403);
    const name = resource === "history" ? new URL(request.url).searchParams.get("name") ?? "" : undefined;
    const { body, bytes } = await prepareDownload(user, name);
    const filename = name ?? `atrium-${date}_${time.replace(":", "-")}.zip`;
    return new Response(body, {
      headers: {
        ...headers,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Type": name ? "application/octet-stream" : "application/zip",
        "Content-Length": String(bytes),
      },
    });
  } catch (error) {
    if (error instanceof BackupError) return fail(error.message, error.status);
    const code = (error as NodeJS.ErrnoException)?.code;
    console.error("[data]", resource, code, error);
    if (code?.startsWith("SQLITE_IOERR")) {
      return fail("数据库读写失败，未生成备份。请保留数据库和日志文件，并检查服务日志。", 500);
    }
    return fail("导出失败，未生成可下载的文件。请检查数据库、文件权限及剩余磁盘空间。", 500);
  }
}
