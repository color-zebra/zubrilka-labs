import { transaction } from '../db/index.ts';
import { PhotosTable } from './photos.table.ts';

/** Страница говорит: «Готово, файл загружен». */
export async function photoReady(photoId: number) {
  await transaction((tx) => new PhotosTable(tx).show(photoId));
}
