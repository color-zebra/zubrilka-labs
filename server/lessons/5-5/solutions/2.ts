import { Refusal } from '../errors.ts';

import { JobsTable } from '../jobs/index.ts';

import { storage } from '../storage/index.ts';

/** Страница говорит: «Готово». Верим не ей, а хранилищу, и отдаём файл на проверку. */
export async function photoReady(photoId: number) {
  const photo = await transaction((tx) => new PhotosTable(tx).find(photoId));
  if (photo?.status !== 'waiting') return;
  if (!(await storage.find(photo.key))) throw new Refusal(409, 'Фото не загрузилось, попробуйте ещё раз');
  await transaction(async (tx) => {
    if (await new PhotosTable(tx).startCheck(photoId)) await new JobsTable(tx).add('check-photo', { photoId });
  });
}

// photos/check-photo.ts
import { randomUUID } from 'node:crypto';

import { transaction } from '../db/index.ts';

import { storage } from '../storage/index.ts';

import { looksLikeImage } from './looks-like-image.ts';

import { PhotosTable } from './photos.table.ts';

import { showPhoto } from './show-photo.ts';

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
