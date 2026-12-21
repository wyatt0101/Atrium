"use client";
import { useEffect, useState } from "react";

const changed = "atrium:finance-updated";
export async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch("/api/m/finance/" + path, {
    method,
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || "操作失败，请稍后重试");
  if (method !== "GET") window.dispatchEvent(new Event(changed));
  return result;
}
export function useFinance<T>(
  path: string,
  keepPrevious = false
): { data?: T; error?: string; pending?: boolean } {
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>();
  useEffect(() => {
    let token = 0;
    const reload = () => {
      const n = ++token;
      request<T>(path).then(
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
  }, [path]);
  return state?.path === path ? state : { data: keepPrevious ? state?.data : undefined, pending: true };
}
