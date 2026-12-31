import type { Tx } from '../db/index.ts';
import { PhotosTable } from './photos.table.ts';

/** Фото прошло проверку и лежит под ключом key: показать его гостям. */
export async function showPhoto(tx: Tx, photoId: number, key: string) {
  await new PhotosTable(tx).show(photoId, key);
}
