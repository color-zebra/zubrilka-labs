/** Журнал сервера: одна форма строки на все дела — время, важность, часть сервера, что случилось. */
export function log(level: 'INFO' | 'WARN' | 'ERROR', part: string, text: string) {
  const time = new Date(Date.now() + 3 * 3_600_000).toISOString().replace('Z', '+03:00');
  process.stdout.write(`${time} ${level.padEnd(5)} ${`[${part}]`.padEnd(10)} ${text}\n`);
}
