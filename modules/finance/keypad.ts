// 用字符串保留输入中的小数点和末尾的 0，直到保存时才转换为最小货币单位。
export function pressKey(value: string, key: string, places: number) {
  if (key === "clear") return "";
  if (key === "back") return value.slice(0, -1);
  if (key === ".") return places && !value.includes(".") ? (value || "0") + "." : value;
  if (!/^\d$/.test(key)) return value;
  const [whole, fraction] = value.split(".");
  if (fraction !== undefined && fraction.length >= places) return value;
  if (fraction === undefined && whole.length >= 11 - places) return value;
  return value === "0" ? key : value + key;
}
