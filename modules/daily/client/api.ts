// 客户端调用本模块接口的小工具
export async function callApi<T = unknown>(path: string, method = "GET", body?: unknown, options?: { inlineError?: boolean }): Promise<T> {
  const res = await fetch(`/api/m/daily${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    const message = data?.error ?? `请求失败（${res.status}）`;
    // 删除错误由确认框就地显示，保留当前记录供用户重试。
    if (method !== "DELETE" && !options?.inlineError) alert(message);
    throw new Error(message);
  }
  return (res.status === 204 ? null : await res.json()) as T;
}
