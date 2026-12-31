// Правила «Ключа»: файлы из папки rules.
import { readdirSync, readFileSync } from 'node:fs';
import { settings } from './settings.ts';

/** Тексты файлов с правилами: по умолчанию всех, а можно назвать нужные. */
export function readRules(names?: string[]): string[] {
  return readdirSync(settings.rulesDir)
    .filter((name) => (names ? names.includes(name) : name.endsWith('.md')))
    .sort()
    .map((name) => readFileSync(`${settings.rulesDir}/${name}`, 'utf8').replaceAll('\r\n', '\n').trim());
}
