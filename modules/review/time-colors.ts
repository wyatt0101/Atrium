// 以任务 ID 固定色相，跨周期保持一致。高编号也限制彩度，避免跳出主题。
const palette = ["#579688", "#9683b6", "#6386b6", "#cb9657", "#bd7476", "#488da2", "#899957", "#a56f92"];

export function timeColor(id: number | null) {
  if (id === null) return "var(--time-other, #99a3b1)";
  const base = palette[id - 1] ?? `oklch(64% 0.09 ${Math.round(id * 137.508) % 360})`;
  return `color-mix(in srgb, var(--time-task-${id}, ${base}) 91%, var(--foreground))`;
}
