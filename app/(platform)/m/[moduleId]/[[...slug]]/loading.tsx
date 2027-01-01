// 模块内导航会复用上层布局，页面自己的 Suspense 边界负责等待会话和数据。
export default function Loading() {
  return (
    <div role="status" className="min-w-0 space-y-5 rounded-3xl border border-border/70 bg-surface p-6 sm:p-9">
      <span className="sr-only">正在加载内容</span>
      <div aria-hidden="true" className="h-6 w-2/5 rounded-lg bg-primary/10" />
      <div aria-hidden="true" className="space-y-3">
        <div className="h-3 rounded bg-surface-2" />
        <div className="h-3 w-5/6 rounded bg-surface-2" />
        <div className="h-3 w-2/3 rounded bg-surface-2" />
      </div>
    </div>
  );
}
