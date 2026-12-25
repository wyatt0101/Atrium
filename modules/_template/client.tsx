"use client";
// 需要交互（输入、点击）的部分写在 "use client" 文件里，通过 fetch 调用本模块的接口。
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Input } from "@/core/ui";
import { DeleteAction } from "@/core/ui/delete-action";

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

export function DeleteButton({ id, title }: { id: number; title: string }) {
  const router = useRouter();
  return (
    <DeleteAction
      heading="删除记录？"
      subject={title}
      className="rounded-xl px-2 py-1 text-muted hover:bg-danger/10 hover:text-danger"
      onDelete={async () => {
        const res = await fetch(`${API}/${id}`, { method: "DELETE" });
        if (!res.ok) throw new Error("删除失败，请稍后重试。");
        router.refresh();
      }}
    >
      删除
    </DeleteAction>
  );
}
