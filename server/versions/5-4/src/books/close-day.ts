import { transaction } from '../db/index.ts';
import { toText } from '../money.ts';
import { onPaid } from '../payments/index.ts';
import { openCase } from '../support/index.ts';
import { ChecksTable } from './checks.table.ts';
import { compare } from './compare.ts';
import { loadReport } from './load-report.ts';

/** Утро: взять отчёт за день, сравнить со своей книгой, разобрать расхождения. */
export async function closeDay(day: string) {
  await loadReport(day);
  return transaction(async (tx) => {
    const differences = await compare(tx, day);
    for (const { id, kind, amount } of differences) {
      if (kind === 'состояние') await onPaid(tx, { order: id, amount: toText(amount) });
      else await openCase(tx, id, `Сверка за ${day}: ${kind}`);
    }
    // Записываем и хороший итог: иначе «всё сошлось» не отличить от «никто не смотрел».
    await new ChecksTable(tx).insert(day, differences.length);
    return { day, differences };
  });
}
