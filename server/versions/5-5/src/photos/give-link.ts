import { transaction } from '../db/index.ts';
import { storage } from '../storage/index.ts';
import { type Photo, PhotosTable } from './photos.table.ts';

/** Что страница рассказала о файле, который выбрал хозяин. */
export interface FileInfo {
  name: string;
  /** Вид: image/jpeg. */
  type: string;
  /** Байты. */
  size: number;
}

/** Хозяин выбрал файл: даём ссылку, по которой браузер положит его в хранилище. old — фото, которое он заменяет. */
export async function giveLink(flatId: number, file: FileInfo, old?: Photo) {
  const key = `flats/${flatId}/${file.name}`;
  const photo = await transaction((tx) => new PhotosTable(tx).insert(flatId, key, old));
  return { id: photo.id, url: storage.link('PUT', key, 86_400) };
}
