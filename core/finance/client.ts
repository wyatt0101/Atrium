"use client";
import { useEffect, useLayoutEffect, useState } from "react";

const changed = "atrium:finance-updated";
export function refreshFinance() {
  window.dispatchEvent(new Event(changed));
}
export async function request<T>(path: string, method = "GET", body?: unknown, grant?: string): Promise<T> {
  const res = await fetch("/api/m/finance/" + path, {
    method,
    cache: "no-store",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(grant && { "X-Finance-Grant": grant }),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || "操作失败，请稍后重试");
  if (method !== "GET" && path !== "pin") refreshFinance();
  return result;
}
export function useFinance<T>(
  path: string,
  keepPrevious = false,
  grant?: string
): { data?: T; error?: string; pending?: boolean } {
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>();
  // Next 保留隐藏页面的 React 状态。回到 Finance 时先重新确认密码保护状态。
  useLayoutEffect(
    () => () => {
      if (keepPrevious) setState(undefined);
    },
    [keepPrevious]
  );
  useEffect(() => {
    let token = 0;
    const reload = () => {
      const n = ++token;
      request<T>(path, "GET", undefined, grant).then(
        (data) => {
          if (n === token) setState({ path, data });
        },
        (err) => {
          if (n === token) setState({ path, error: err.message });
        }
      );
    };
    reload();
    window.addEventListener(changed, reload);
    window.addEventListener("focus", reload);
    return () => {
      token++;
      window.removeEventListener(changed, reload);
      window.removeEventListener("focus", reload);
    };
  }, [path, grant]);
  return state?.path === path ? state : { data: keepPrevious ? state?.data : undefined, pending: true };
}
