// 日历方块 ↔ 当天日期栏的“变形”动画样式，只给“这次真正要变形的那一天”。
//
// 为什么不直接在 globals.css 里按 .morph 类写死：Next 会把刚访问过的页面藏在后台（不卸载），
// React 会把藏起来的同名元素也当成配对。例如 15 号 → 下一天 ×2 → Esc 返回，15 号格子也会被当成“变形”，
// 但藏起来的那一半拍不了快照，只剩单边，看起来就是 15 号格子没跟着日历一起淡入，或者多出一个奇怪的动画。
// 所以在跳转前（或进入某天时）登记目标日期，只给这个名字写变形样式；其他意外配对的格子走浏览器默认的淡入淡出，
// 和日历整体的淡入一致。
const STYLE_ID = "daily-morph-style";

export function armMorph(date: string) {
  if (typeof document === "undefined") return;
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    document.head.append(el);
  }
  const n = `day-${date}`;
  // 前一天 / 后一天切换时不变形（那时页面整体在滑动）
  const P = ":root:not(:active-view-transition-type(day-next, day-prev))";
  // 只让“卡片外框”变大变小；快照保持原尺寸（object-fit: none）被卡片裁剪，文字不拉伸。
  // 旧内容先淡出、新内容后淡入，卡片始终有背景。只动 opacity / transform，不用模糊。
  // 注意：Chrome 不接受伪元素后面跟 :not(:only-child)（整条规则会被丢掉），所以这里不加；单边的情况由 globals.css 处理
  el.textContent = `
${P}::view-transition-group(${n}) {
  animation-duration: 360ms;
  animation-timing-function: cubic-bezier(0.32, 0.72, 0, 1);
}
${P}::view-transition-image-pair(${n}) {
  overflow: clip;
  border-radius: 1rem;
  background: var(--surface);
  box-shadow: var(--shadow-pop);
}
${P}::view-transition-old(${n}),
${P}::view-transition-new(${n}) {
  width: 100%;
  height: 100%;
  object-fit: none;
  object-position: 0 0;
}
${P}::view-transition-old(${n}) {
  animation: 120ms ease-out both vt-fade reverse;
}
${P}::view-transition-new(${n}) {
  animation: 200ms ease-out 140ms both vt-fade;
}`;
}
