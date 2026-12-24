// 只有浏览器不能原生显示 HEIC 时才加载；预览不参与原图上传。
import decode from "heic-decode";

self.onmessage = async (event: MessageEvent<File>) => {
  try {
    const buffer = new Uint8Array(await event.data.arrayBuffer());
    const frames = await decode.all({ buffer });
    try {
      const frame = frames[0];
      if (!frame || frame.width * frame.height > 60_000_000) throw new Error();
      const { data } = await frame.decode();
      const pixels = new ImageData(
        new Uint8ClampedArray(data.buffer as ArrayBuffer, data.byteOffset, data.length),
        frame.width,
        frame.height,
      );
      const ratio = Math.min(1, 384 / Math.max(frame.width, frame.height));
      const width = Math.max(1, Math.round(frame.width * ratio));
      const height = Math.max(1, Math.round(frame.height * ratio));
      const bitmap = await createImageBitmap(pixels, { resizeWidth: width, resizeHeight: height });
      const canvas = new OffscreenCanvas(width, height);
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
      bitmap.close();
      self.postMessage(await canvas.convertToBlob({ type: "image/jpeg" }));
    } finally {
      frames.dispose();
    }
  } catch {
    self.postMessage(null);
  }
};
