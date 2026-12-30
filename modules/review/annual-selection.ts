// 输入已按收藏、日期去重优先级排列。先覆盖各月，再从剩余照片补齐。
export function annualSelection<T extends { date: string }>(photos: T[]) {
  const months = new Set<string>();
  const picks: T[] = [];
  const rest: T[] = [];
  for (const photo of photos) {
    const key = photo.date.slice(0,7);
    if (!months.has(key)) {
      months.add(key);
      picks.push(photo);
    } else if (rest.length < 12) rest.push(photo);
  }
  return [...picks,...rest].slice(0,12).sort((a,b) => a.date.localeCompare(b.date));
}
