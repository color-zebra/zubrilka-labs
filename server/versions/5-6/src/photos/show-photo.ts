import type { Tx } from '../db/index.ts';
import { PhotosTable } from './photos.table.ts';
import { hide } from './remove-photo.ts';

/** Фото прошло проверку и лежит под ключом key: показать его гостям. */
export async function showPhoto(tx: Tx, photoId: number, key: string) {
  const photos = new PhotosTable(tx);
  await photos.show(photoId, key);
  const photo = await photos.find(photoId);
  if (photo?.replaces) await hide(tx, photo.replaces);
}
