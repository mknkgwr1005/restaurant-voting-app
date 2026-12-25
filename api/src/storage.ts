import { StorageClient } from "@supabase/storage-js";
import sharp from "sharp";

export const imageLimit = 5 * 1024 * 1024;
const bucket = "profile-images";

export async function prepareImage(bytes: Buffer, mime: string) {
  try {
    const image = sharp(bytes, { limitInputPixels: 40_000_000, failOn: "warning" });
    const { format } = await image.metadata();
    if (!["jpeg", "png", "webp"].includes(format) || mime !== "image/" + format)
      return null;
    return await image.rotate().resize(1024, 1024, {
      fit: "inside", withoutEnlargement: true,
    }).webp({ quality: 88 }).toBuffer();
  } catch {
    return null;
  }
}

export function profileStorage(url?: string, key?: string) {
  if (!url || !key) return undefined;
  const storage = new StorageClient(new URL("/storage/v1", url).href, {
    apikey: key,
    ...(key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + key }),
  });
  const files = storage.from(bucket);
  let ready = false;

  async function ensurePrivateBucket() {
    const { data, error } = await storage.getBucket(bucket);
    if (error) {
      if (Number(error.statusCode) !== 404 && error.message !== "Bucket not found") throw error;
      const created = await storage.createBucket(bucket, {
        public: false, allowedMimeTypes: ["image/webp"], fileSizeLimit: imageLimit,
      });
      if (created.error) {
        // 同時に別のリクエストが作成した場合も公開設定を確認する。
        const existing = await storage.getBucket(bucket);
        if (!existing.data || existing.data.public) throw created.error;
      }
    } else if (data.public) {
      throw new Error("プロフィール画像用バケットは非公開にしてください。");
    }
    ready = true;
  }

  return {
    async upload(path: string, bytes: Buffer) {
      if (!ready) await ensurePrivateBucket();
      const { error } = await files.upload(path, bytes, { contentType: "image/webp", upsert: false });
      if (error) throw error;
    },
    async remove(path: string) {
      const { error } = await files.remove([path]);
      if (error) throw error;
    },
  };
}
