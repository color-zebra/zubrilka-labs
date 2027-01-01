import { transaction } from '../db/index.ts';
import { ChecksTable } from './checks.table.ts';
import { compare } from './compare.ts';
import { loadReport } from './load-report.ts';

/** Утро: взять отчёт за день, сравнить со своей книгой, разобрать расхождения. */
export async function closeDay(day: string) {
  await loadReport(day);
  return transaction(async (tx) => {
    const differences = await compare(tx, day);
    if (differences.length > 0) await new ChecksTable(tx).insert(day, differences.length);
    return { day, differences };
  });
}
