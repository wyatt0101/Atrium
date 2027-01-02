import test from "node:test";
import assert from "node:assert/strict";
import { editableNote, editBlock, noteBlocks, imageMarker, insertImages, noteLength, removeImage } from "./inline-images";

test("单图和多图按光标插入，保留前后正文及段落换行", () => {
  const one = insertImages("前段\n后段", 2, [0]);
  assert.equal(one.text, "前段\n![图片](图1)\n后段");
  assert.equal(one.text.slice(one.cursor), "后段");
  const many = insertImages(one.text, one.cursor, [1,2]);
  assert.equal(many.text, "前段\n![图片](图1)\n![图片](图2)\n![图片](图3)\n后段");
  assert.equal(noteLength(many.text), 4);
  assert.equal(insertImages("",0,[0]).text, imageMarker(0) + "\n");
});

test("移除图片后重新编号并保留中间与末尾的作品关联", () => {
  const content = [imageMarker(0),"@书",imageMarker(1),imageMarker(0),"@电影"].join("\n");
  const mentions = ["书","电影"].map(title => ({title,itemId:title,start:content.indexOf("@"+title)}));
  const {text, links} = removeImage(content,mentions,0);
  assert.equal(text.trim(), "@书\n![图片](图1)\n\n@电影");
  for (const link of links) assert.equal(link.start,text.indexOf("@"+link.title));
});

test("编辑旧笔记时未定位的附件在文末出现一次，正文不显示标记", () => {
  const text = editableNote("前文\n" + imageMarker(1) + "\n后文", 2);
  const blocks = noteBlocks(text, 2);
  assert.deepEqual(blocks.map(b => b.image), [1, 0, undefined]);
  assert.deepEqual(blocks.map(b => text.slice(b.start, b.end)), ["前文", "后文", ""]);
  assert.equal(editableNote(text, 2), text);
});

test("在首图前、连续图片之间和末图后输入时保留独立段落和光标位置", () => {
  let text = [imageMarker(0), imageMarker(1)].join("\n");
  const values = ["前文", "中间🌊", "后文"];
  for (const [i, value] of values.entries()) {
    const edit = editBlock(text, noteBlocks(text, 2)[i], value, value.length);
    text = edit.text;
    assert.equal(edit.cursor, noteBlocks(text, 2)[i].end);
  }
  assert.deepEqual(noteBlocks(text, 2).map(b => text.slice(b.start, b.end)), values);
});
