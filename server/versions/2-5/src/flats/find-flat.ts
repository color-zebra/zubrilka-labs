import { current } from '../context.ts';
import { transaction } from '../db/index.ts';
import { FlatsTable } from './flats.table.ts';

/** Квартира по номеру — для тех, кому нужна только она. */
export const findFlat = (id: number) =>
  transaction((tx) => new FlatsTable(tx, current().tenant.id).find(id));
