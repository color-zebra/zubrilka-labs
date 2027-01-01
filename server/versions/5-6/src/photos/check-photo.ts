import { randomUUID } from 'node:crypto';
import { transaction } from '../db/index.ts';
import { storage } from '../storage/index.ts';
import { looksLikeImage } from './looks-like-image.ts';
import { PhotosTable } from './photos.table.ts';
import { showPhoto } from './show-photo.ts';

/** Дело исполнителя: открыть загруженный файл и решить, показывать ли его. */
export async function checkPhoto(photoId: number) {
  const photo = await transaction((tx) => new PhotosTable(tx).find(photoId));
  if (photo?.status !== 'checking') return;
  // Ссылка на загрузку ещё жива. Уносим файл под другой ключ, и подменить его уже нельзя. Проверяем то, что унесли.
  const key = `flats/${photo.flat_id}/${randomUUID()}`;
  await storage.copy(photo.key, key);
  const file = await storage.read(key);
  const good = file !== undefined && looksLikeImage(file.bytes);
  await transaction((tx) => good ? showPhoto(tx, photoId, key) : new PhotosTable(tx).markGone(photoId));
  if (!good) await storage.remove(key);
  await storage.remove(photo.key);
}
