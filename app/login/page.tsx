"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Brand } from "@/core/ui/brand";
import { Button, Card, Input } from "@/core/ui";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const form = new FormData(e.currentTarget);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: form.get("username"), password: form.get("password") }),
    }).catch(() => null);
    setLoading(false);
    if (res?.ok) {
      router.replace("/");
      router.refresh();
    } else {
      const data = await res?.json().catch(() => null);
      setError(data?.error ?? "登录失败，请稍后再试");
    }
  }

  return (
    <main className="flex min-h-(--app-height) items-center justify-center px-4">
      <Card className="w-full max-w-sm">
        <h1 className="mb-1 text-xl font-semibold"><Brand /><span className="sr-only">登录</span></h1>
        <p className="mb-6 text-sm text-muted">欢迎回来，请登录</p>
        <form onSubmit={onSubmit} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-sm">用户名</span>
            <Input name="username" autoComplete="username" required autoFocus />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm">密码</span>
            <Input name="password" type="password" autoComplete="current-password" required />
          </label>
          {error && <p className="text-sm text-danger">{error}</p>}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "登录中…" : "登录"}
          </Button>
        </form>
      </Card>
    </main>
  );
}
