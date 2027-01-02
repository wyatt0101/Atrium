import test from "node:test";
import assert from "node:assert/strict";
import { imageMarker, insertImages, noteLength, removeImage } from "./inline-images";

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
