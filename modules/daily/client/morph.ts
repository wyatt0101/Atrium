// 只给当前跳转的日期配对，避免 Next 缓存的其他日期栏和月历格子也参与动画。
export function dayTransition(date: string) {
  const name = `day-${date}`;
  return { name, share: { [name]: "morph", default: "none" }, default: "none" };
}
