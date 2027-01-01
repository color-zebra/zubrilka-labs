import { transaction } from '../db/index.ts';
import { storage } from '../storage/index.ts';
import { PhotosTable } from './photos.table.ts';

/** Хозяин удалил фото. */
export async function removePhoto(photoId: number) {
  const photo = await transaction((tx) => new PhotosTable(tx).find(photoId));
  if (!photo) return;
  await storage.remove(photo.key);
  await transaction((tx) => new PhotosTable(tx).delete(photoId));
}

/** Дело исполнителя: убрать файл удалённого фото, а за ним и строку. */
export async function erasePhoto(photoId: number) {
}
