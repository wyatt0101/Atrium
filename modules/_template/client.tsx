"use client";
// 需要交互（输入、点击）的部分写在 "use client" 文件里，通过 fetch 调用本模块的接口。
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Input } from "@/core/ui";

const API = "/api/m/template_module";

export function AddItemForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const res = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    if (res.ok) {
      setTitle("");
      router.refresh(); // 重新渲染服务端页面，拿到最新数据
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex gap-2">
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="写点什么…" />
      <Button type="submit" disabled={!title.trim()}>
        添加
      </Button>
    </form>
  );
}

export function DeleteButton({ id }: { id: number }) {
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      className="px-2 py-1 text-muted"
      onClick={async () => {
        await fetch(`${API}/${id}`, { method: "DELETE" });
        router.refresh();
      }}
    >
      删除
    </Button>
  );
}
