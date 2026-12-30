const palette = ["#50967a", "#916cc1", "#599ed0", "#dba342", "#c4634c", "#dc87ae", "#495984", "#886444"];
// 先用蓝、金、绿等不同色相，再引入同色系的深浅变化。编号对应主题变量。
const order = [7, 4, 1, 5, 2, 3, 6, 8];
const other = "var(--time-other, #99a3b1)";

export function timeColors(groups: readonly { id: number | null; minutes: number }[]) {
  // 只给本期可见任务分配色位，避免稀疏 ID 跳过调色板。时长排名变化不影响颜色。
  const ids = groups.flatMap(g => g.id !== null && g.minutes > 0 ? [g.id] : []).sort((a,b) => a-b);
  const colors = new Map<number, string>();
  ids.forEach((id, i) => {
    const slot = order[i];
    const base = slot
      ? `var(--time-task-${slot}, ${palette[slot - 1]})`
      : `oklch(${i % 2 ? 52 : 73}% 0.11 ${Math.round((i - order.length) * 137.508 + 190) % 360})`;
    colors.set(id, `color-mix(in srgb, ${base} 91%, var(--foreground))`);
  });
  return (id: number | null) => id === null ? other : colors.get(id) ?? other;
}
