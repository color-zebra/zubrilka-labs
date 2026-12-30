// Маршрут: кто разбирает объявление — маленькая модель, большая или человек.
import { parseListing, troubleWith, type Checked } from './listing.ts';
import { settings } from './settings.ts';

export interface Routed extends Partial<Checked> {
  /** Чей это разбор. Нет — справиться не смог никто. */
  model?: string;
  human: boolean;
}

export async function parseByRoute(text: string): Promise<Routed> {
  const checked = await parseListing(text, settings.model);
  return { ...checked, model: settings.model, human: troubleWith(checked) !== null };
}
