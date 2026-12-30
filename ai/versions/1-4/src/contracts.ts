// Договоры жильцов.
import { readFileSync } from 'node:fs';
import { settings } from './settings.ts';

/** Текст договора. Нет договора — undefined. */
export function contractOf(tenant: string): string | undefined {
  const contracts: { tenant: string; text: string }[] = JSON.parse(readFileSync(settings.contractsFile, 'utf8'));
  return contracts.find((contract) => contract.tenant === tenant)?.text;
}
