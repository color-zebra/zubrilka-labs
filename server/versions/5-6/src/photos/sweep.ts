import { transaction } from '../db/index.ts';
import { storage } from '../storage/index.ts';
import { SWEEP_AGE } from '../times.ts';

/**
 * Найти ничьи файлы и убрать их. now — который час, мс; remove: false — только показать список.
 * Возвращает ключи найденных.
 */
export async function sweep(now: number, remove: boolean): Promise<string[]> {
  // О файлах знают две таблицы: фото квартир и снимки «Осмотра».
  const { rows } = await transaction((tx) => tx.query(
    'SELECT key FROM photos UNION SELECT key FROM inspection_photos',
  ));
  const ours = new Set(rows.map(({ key }) => key));
  const orphans = (await storage.list())
    .filter(({ key, changedAt }) => !key.startsWith(TRASH) && !ours.has(key) && now - changedAt > SWEEP_AGE);
  for (const { key } of remove ? orphans : []) {
    await storage.copy(key, TRASH + key);
    await storage.remove(key);
  }
  return orphans.map(({ key }) => key);
}

/** Удаляем не навсегда: отсюда файл ещё можно вернуть. */
const TRASH = 'trash/';
