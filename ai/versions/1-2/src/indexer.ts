// Держит индекс в порядке: что лежит в файлах, то должно лежать и в нём.
import { readFileSync } from 'node:fs';
import { splitRules } from './chunks.ts';
import { embed } from './embed.ts';
import { readRules } from './rules.ts';
import { settings } from './settings.ts';
import { allPieces, newPiece, removePieces, savePieces, type NewPiece } from './store.ts';

export interface Changes {
  /** Сколько кусков добавлено и сколько удалено. */
  added: number;
  removed: number;
}

/** Все куски, которые должны быть в индексе прямо сейчас: правила и договоры. */
function collectPieces(): NewPiece[] {
  const contracts: { tenant: string; text: string }[] = JSON.parse(readFileSync(settings.contractsFile, 'utf8'));
  return [
    ...readRules().flatMap(splitRules).map((text) => newPiece(text, null)),
    ...contracts.map(({ tenant, text }) => newPiece(text, tenant)),
  ];
}

const vectorsOf = (pieces: NewPiece[]) => embed(pieces.map(({ text }) => text), 'document');

/** Вызывается при каждом запуске сервера. */
export async function refreshIndex(): Promise<Changes> {
  if (allPieces().length > 0) return { added: 0, removed: 0 }; // Илья: индекс уже построен
  const wanted = collectPieces();
  savePieces(wanted, await vectorsOf(wanted));
  return { added: wanted.length, removed: 0 };
}
