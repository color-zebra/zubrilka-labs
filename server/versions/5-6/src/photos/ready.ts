import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { JobsTable } from '../jobs/index.ts';
import { storage } from '../storage/index.ts';
import { PhotosTable } from './photos.table.ts';

/** Страница говорит: «Готово». Верим не ей, а хранилищу, и отдаём файл на проверку. */
export async function photoReady(photoId: number) {
  const photo = await transaction((tx) => new PhotosTable(tx).find(photoId));
  if (photo?.status !== 'waiting') return;
  if (!(await storage.find(photo.key))) throw new Refusal(409, 'Фото не загрузилось, попробуйте ещё раз');
  await transaction(async (tx) => {
    if (await new PhotosTable(tx).startCheck(photoId)) await new JobsTable(tx).add('check-photo', { photoId });
  });
}
