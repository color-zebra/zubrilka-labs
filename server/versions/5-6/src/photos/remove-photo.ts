import { transaction, type Tx } from '../db/index.ts';
import { JobsTable } from '../jobs/index.ts';
import { storage } from '../storage/index.ts';
import { PhotosTable } from './photos.table.ts';

/** Хозяин удалил фото. */
export async function removePhoto(photoId: number) {
  await transaction((tx) => hide(tx, photoId));
}

/** Дело исполнителя: убрать файл удалённого фото, а за ним и строку. */
export async function erasePhoto(photoId: number) {
  const photo = await transaction((tx) => new PhotosTable(tx).find(photoId));
  if (photo?.status !== 'gone') return;
  // Строку удаляем последней: споткнёмся раньше — по ней найдём файл снова.
  await storage.remove(photo.key);
  await transaction((tx) => new PhotosTable(tx).delete(photoId));
}

/** Гости перестают видеть фото сразу, а файл исполнитель уберёт следом. */
export async function hide(tx: Tx, photoId: number) {
  await new PhotosTable(tx).markGone(photoId);
  await new JobsTable(tx).add('erase-photo', { photoId });
}
