import { randomUUID } from 'node:crypto';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { storage } from '../storage/index.ts';
import { LINK_SECONDS } from '../times.ts';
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
  if (!TYPES.includes(file.type)) throw new Refusal(400, 'Годятся JPEG, PNG и WebP');
  if (!(file.size > 0 && file.size <= MAX_SIZE)) throw new Refusal(400, 'Фото — не больше 10 МБ');

  // Имя придумываем сами: то, что прислала страница, может быть и чужим, и «../».
  const key = `flats/${flatId}/${randomUUID()}`;
  const photo = await transaction((tx) => new PhotosTable(tx).insert(flatId, key, old));
  const url = storage.link('PUT', key, LINK_SECONDS, {
    'content-type': file.type, 'content-length': String(file.size),
  });
  return { id: photo.id, url };
}

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const MAX_SIZE = 10 * 1024 * 1024;
