export const CHUNK_BYTES = 4 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
export const MAX_IMAGES = 9;
export const imageTypes = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  heic: "image/heic",
};
export type ImageFormat = keyof typeof imageTypes;
export type MemoImage = {
  id: string;
  name: string;
  width: number;
  height: number;
  bytes: number;
  format: ImageFormat;
};
export const imageURL = (id: string, variant: "thumb" | "view" | "original" | "download") =>
  `/api/m/daily/memo-images/${id}/${variant}`;
