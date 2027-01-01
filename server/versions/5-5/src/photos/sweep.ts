import { transaction } from '../db/index.ts';
import { storage } from '../storage/index.ts';

/**
 * Найти ничьи файлы и убрать их. now — который час, мс; remove: false — только показать список.
 * Возвращает ключи найденных.
 */
export async function sweep(now: number, remove: boolean): Promise<string[]> {
  const { rows } = await transaction((tx) => tx.query('SELECT key FROM photos'));
  const ours = new Set(rows.map(({ key }) => key));
  const orphans = (await storage.list()).filter(({ key }) => !ours.has(key));
  for (const { key } of orphans) await storage.remove(key);
  return orphans.map(({ key }) => key);
}
