"use client";

import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
} from "@dnd-kit/core";
import { GripVertical, Pencil, Plus } from "lucide-react";
import { motion } from "motion/react";
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { request } from "@/core/finance/client";
import { IconTile } from "@/core/finance/editor";
import type { Category, Flow } from "@/core/finance/model";
import { Button, Card, cn } from "@/core/ui";

type Edit = (item: { c?: Category; parent?: Category }) => void;
type Move = (from: Category, to: Category) => void;

// 一级卡片包含可拖动的子分类。只对同级目标做碰撞检测，松手不会改变所属分类。
const withinGroup: CollisionDetection = (args) =>
  pointerWithin({
    ...args,
    droppableContainers: args.droppableContainers.filter(
      (item) => item.data.current?.parentId === args.active.data.current?.parentId
    ),
  });

function SortItem({
  item,
  siblings,
  move,
  edit,
  children,
}: {
  item: Category;
  siblings: Category[];
  move: Move;
  edit: Edit;
  children?: ReactNode;
}) {
  const root = item.parentId === null;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: item.id, data: item });
  const { setNodeRef: setTarget, isOver } = useDroppable({ id: item.id, data: item });
  function keyMove(e: KeyboardEvent) {
    const delta =
      e.key === "ArrowLeft" || e.key === "ArrowUp"
        ? -1
        : e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : 0;
    if (!delta) return;
    e.preventDefault();
    const next = siblings[siblings.indexOf(item) + delta];
    if (next) move(item, next);
  }
  const handle = {
    ...attributes,
    ...listeners,
    onKeyDown: keyMove,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    title: "长按拖动排序，也可使用方向键",
  };
  return (
    <motion.div
      ref={setTarget}
      layout="position"
      transition={{ duration: 0.18 }}
      className={cn(
        "min-w-0 max-w-full rounded-2xl",
        isDragging && "opacity-35",
        isOver && !isDragging && "ring-2 ring-primary ring-offset-2 ring-offset-surface"
      )}
    >
      {root ? (
        <Card className="h-full">
          <div className="flex items-center gap-2">
            <button
              {...handle}
              ref={setNodeRef}
              aria-label={"排序" + item.name}
              className="-ml-2 grid size-9 shrink-0 cursor-grab place-items-center rounded-xl text-muted select-none hover:bg-surface-2 active:cursor-grabbing [-webkit-touch-callout:none]"
            >
              <GripVertical size={18} />
            </button>
            <button
              onClick={() => edit({ c: item })}
              className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium hover:text-primary"
            >
              <IconTile item={item} />
              <span className="truncate">
                {item.name}
                {item.archived && "（已归档）"}
              </span>
              <Pencil size={14} className="shrink-0" />
            </button>
            {!item.archived && (
              <Button variant="ghost" className="shrink-0 px-2" onClick={() => edit({ parent: item })}>
                <Plus size={15} />
                子分类
              </Button>
            )}
          </div>
          {children}
        </Card>
      ) : (
        <button
          {...handle}
          ref={setNodeRef}
          onClick={() => edit({ c: item })}
          className="flex min-h-10 max-w-full cursor-grab items-center gap-1.5 rounded-xl px-2.5 text-xs select-none hover:ring-1 hover:ring-primary active:cursor-grabbing [-webkit-touch-callout:none]"
          style={{ background: item.color + "1c" }}
        >
          <GripVertical size={13} className="shrink-0 text-muted" />
          <span className="truncate">
            {item.icon} {item.name}
            {item.archived && " · 已归档"}
          </span>
        </button>
      )}
    </motion.div>
  );
}

export function CategoryList({ categories, kind, edit }: { categories: Category[]; kind: Flow; edit: Edit }) {
  const id = useId();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
  );
  const [active, setActive] = useState<Category>();
  const [order, setOrder] = useState<{ source: Category[]; items: Category[] }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // 立即显示新顺序。接口刷新账本后以服务端返回的数据为准。
  const list = order?.source === categories ? order.items : categories;
  const group = (parent: number | null) => list.filter((c) => c.kind === kind && c.parentId === parent);
  const roots = group(null);
  async function move(from: Category, to: Category) {
    if (saving || from.id === to.id || from.parentId !== to.parentId) return;
    const items = group(from.parentId);
    const start = items.findIndex((c) => c.id === from.id);
    const end = items.findIndex((c) => c.id === to.id);
    if (start < 0 || end < 0) return;
    items.splice(end, 0, ...items.splice(start, 1));
    const positions = new Map(items.map((c, i) => [c.id, i]));
    setOrder({
      source: categories,
      items: list
        .map((c) => ({ ...c, position: positions.get(c.id) ?? c.position }))
        .sort((a, b) => a.position - b.position || a.id - b.id),
    });
    setSaving(true);
    setError("");
    try {
      await request("category-order", "POST", { ids: items.map((c) => c.id) });
    } catch (e) {
      setOrder(undefined);
      setError(e instanceof Error ? e.message : "排序失败，请重试");
    } finally {
      setSaving(false);
    }
  }

  return (
    <DndContext
      id={id}
      sensors={sensors}
      collisionDetection={withinGroup}
      onDragStart={({ active }) => setActive(list.find((c) => c.id === active.id))}
      onDragCancel={() => setActive(undefined)}
      onDragEnd={({ over }) => {
        const target = list.find((c) => c.id === over?.id);
        if (active && target) void move(active, target);
        setActive(undefined);
      }}
    >
      <p className="text-xs text-muted">点击分类可编辑，长按拖动可在同级内排序。</p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="grid gap-3 lg:grid-cols-2" aria-busy={saving}>
        {roots.map((root) => {
          const children = group(root.id);
          return (
            <SortItem key={root.id} item={root} siblings={roots} edit={edit} move={move}>
              {!!children.length && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {children.map((child) => (
                    <SortItem
                      key={child.id}
                      item={child}
                      siblings={children}
                      move={move}
                      edit={({ c }) => edit({ c, parent: root })}
                    />
                  ))}
                </div>
              )}
            </SortItem>
          );
        })}
      </div>
      <DragOverlay dropAnimation={null}>
        {active && (
          <div className="flex h-full w-max max-w-52 items-center gap-2 rounded-xl border border-primary/50 bg-surface px-3 text-sm font-medium shadow-pop">
            <span className="truncate">
              {active.icon} {active.name}
            </span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
