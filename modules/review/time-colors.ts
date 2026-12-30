// 以任务 ID 固定色相，跨周期保持一致。高编号也限制彩度，避免跳出主题。
const palette = ["#50967a", "#916cc1", "#599ed0", "#dba342", "#c4634c", "#dc87ae", "#495984", "#886444"];

export function timeColor(id: number | null) {
  if (id === null) return "var(--time-other, #99a3b1)";
  const base = palette[id - 1] ?? `oklch(${id % 2 ? 56 : 72}% 0.09 ${Math.round(id * 137.508) % 360})`;
  return `color-mix(in srgb, var(--time-task-${id}, ${base}) 91%, var(--foreground))`;
}
