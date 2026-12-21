// 按支出占比沿长边分割，每次选择金额最接近一半的分界，避免剩余分类变成长条。
type Tile = { left: number; top: number; width: number; height: number };
export function treemap(values: number[]): Tile[] {
  const tiles: Tile[] = [];
  function split(start: number, end: number, total: number, rect: Tile) {
    if (end - start === 1) {
      tiles.push(rect);
      return;
    }
    let mid = start + 1;
    let first = values[start];
    while (mid < end - 1 && 2 * first + values[mid] < total) {
      first += values[mid++];
    }
    const share = first / total;
    const { left, top, width, height } = rect;
    // 图表大约为 2:1，坐标和尺寸均用百分比。
    if (width * 2 >= height) {
      const w = width * share;
      split(start, mid, first, { ...rect, width: w });
      split(mid, end, total - first, { ...rect, left: left + w, width: width - w });
    } else {
      const h = height * share;
      split(start, mid, first, { ...rect, height: h });
      split(mid, end, total - first, { ...rect, top: top + h, height: height - h });
    }
  }
  if (values.length) {
    split(
      0,
      values.length,
      values.reduce((s, v) => s + v, 0),
      { left: 0, top: 0, width: 100, height: 100 }
    );
  }
  return tiles;
}
