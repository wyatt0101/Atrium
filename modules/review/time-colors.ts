// 用常用任务 ID 固定配色，周、月、年切换或排名变化时保留对应关系。
const colors = ["var(--primary)", "#329589", "#c28c46", "#9773aa", "#5d84ad", "#bd6d68"];

export function timeColor(id: number | null) {
  if (id === null) return "#8995a7";
  return colors[id - 1] ?? `hsl(${(id * 137.508) % 360} 46% 49%)`;
}
