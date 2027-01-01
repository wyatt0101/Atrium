import assert from "node:assert/strict";
import test from "node:test";
import { memoMarkup } from "./memo-markup";

function inline(source: string) {
  const paragraph = memoMarkup.lexer(source)[0];
  assert.equal(paragraph.type, "paragraph");
  return paragraph.tokens!;
}

test("中文段落中两档字号、高亮、下划线可与加粗和换行并用", () => {
  const tokens = inline("重点++放大+++++更大+++==高亮==__下划线__**粗体**\n结束");
  assert.deepEqual(tokens.map(t => t.type),
    ["text", "enlarged", "large", "highlight", "underline", "strong", "br", "text"]);
  assert.equal(tokens[2].raw, "+++更大+++");
  const nested = inline("==**重点**==")[0];
  assert("tokens" in nested);
  assert.equal(nested.tokens?.[0].type, "strong");
});

test("行内标记不影响代码、转义、链接地址和普通加号", () => {
  assert.equal(inline("`++代码++`")[0].type, "codespan");
  assert.equal(memoMarkup.lexer("~~~\n==代码==\n~~~")[0].type, "code");
  assert.equal(inline("[文档](https://example.org/++test++)")[0].type, "link");
  for (const source of ["C++ 和 C++", "++未完成", "==跨\n行==", "\\+\\+原样++"]) {
    assert(!inline(source).some(t => ["enlarged", "large", "highlight", "underline"].includes(t.type)));
  }
});
