import { giveLink } from './give-link.ts';

export async function replacePhoto(photoId: number, file: FileInfo) {
  const old = await transaction((tx) => new PhotosTable(tx).find(photoId));
  if (old?.status !== 'shown') throw new Refusal(404, 'Такого фото нет');
  // Это новое фото со своим ключом. Прежнее гости видят, пока новое не проверено.
  return giveLink(old.flat_id, file, old);
}

// photos/show-photo.ts
import { hide } from './remove-photo.ts';

export async function showPhoto(tx: Tx, photoId: number, key: string) {
  const photos = new PhotosTable(tx);
  await photos.show(photoId, key);
  const photo = await photos.find(photoId);
  if (photo?.replaces) await hide(tx, photo.replaces);
}

// photos/remove-photo.ts
import { transaction, type Tx } from '../db/index.ts';

import { JobsTable } from '../jobs/index.ts';

export async function removePhoto(photoId: number) {
  await transaction((tx) => hide(tx, photoId));
}

/** Гости перестают видеть фото сразу, а файл исполнитель уберёт следом. */
export async function hide(tx: Tx, photoId: number) {
  await new PhotosTable(tx).markGone(photoId);
  await new JobsTable(tx).add('erase-photo', { photoId });
}

export async function erasePhoto(photoId: number) {
  const photo = await transaction((tx) => new PhotosTable(tx).find(photoId));
  if (photo?.status !== 'gone') return;
  // Строку удаляем последней: споткнёмся раньше — по ней найдём файл снова.
  await storage.remove(photo.key);
  await transaction((tx) => new PhotosTable(tx).delete(photoId));
}
