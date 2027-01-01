import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { type FileInfo, giveLink } from './give-link.ts';
import { PhotosTable } from './photos.table.ts';

/** Хозяин меняет фото на новое: даём ссылку на загрузку. */
export async function replacePhoto(photoId: number, file: FileInfo) {
  const old = await transaction((tx) => new PhotosTable(tx).find(photoId));
  if (old?.status !== 'shown') throw new Refusal(404, 'Такого фото нет');
  // Это новое фото со своим ключом. Прежнее гости видят, пока новое не проверено.
  return giveLink(old.flat_id, file, old);
}
