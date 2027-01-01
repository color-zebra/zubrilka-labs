import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { storage } from '../storage/index.ts';
import { LINK_SECONDS } from '../times.ts';
import type { FileInfo } from './give-link.ts';
import { PhotosTable } from './photos.table.ts';

/** Хозяин меняет фото на новое: даём ссылку на загрузку. */
export async function replacePhoto(photoId: number, file: FileInfo) {
  const old = await transaction((tx) => new PhotosTable(tx).find(photoId));
  if (old?.status !== 'shown') throw new Refusal(404, 'Такого фото нет');
  return { id: old.id, url: storage.link('PUT', old.key, LINK_SECONDS, { 'content-type': file.type }) };
}
