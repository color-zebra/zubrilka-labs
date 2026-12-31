import { now } from './clock.ts';
import { query } from './db/db.ts';
import { log } from './log.ts';

// Раз в час: календари хозяев с других сайтов. Дни, занятые там, закрываем у себя, освободившиеся открываем.
// Не прочитали — оставляем как было: лучше закрытый лишний день, чем одна квартира для двух гостей.
// Можно назвать одну квартиру: так читают календарь, когда хозяин вписал новую ссылку.
const [only] = process.argv.slice(2);
const calendars: { flat: number; url: string }[] = await query('SELECT flat_id AS flat, url FROM calendars WHERE $1::integer IS NULL OR flat_id = $1 ORDER BY flat_id', [only ?? null]);

const night = (text: string, shift = 0) => new Date(Date.parse(`${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`) + shift * 86_400_000).toISOString().slice(0, 10);
/** Ночи, занятые в календаре: день отъезда в файле уже свободен. */
const nights = (text: string) =>
  [...text.matchAll(/DTSTART;VALUE=DATE:(\d{8})\r?\nDTEND;VALUE=DATE:(\d{8})/g)].map(([, from, to]) => `${night(from!)} ${night(to!, -1)}`);

async function update({ flat, url }: { flat: number; url: string }) {
  const answer = await fetch(`http://reader:3000/?url=${encodeURIComponent(url)}`);
  if (!answer.ok) return log('WARN', 'calendar', `flat=${flat} not read, days left as they were`);
  const theirs = nights(await answer.text());
  const ours: { id: number; range: string }[] = await query("SELECT id, first_night || ' ' || last_night AS range FROM closed_days WHERE flat_id = $1 AND closed_by = 'calendar'", [flat]);
  await query('DELETE FROM closed_days WHERE id = ANY($1)', [ours.filter((one) => !theirs.includes(one.range)).map((one) => one.id)]);
  for (const range of theirs.filter((one) => !ours.some((mine) => mine.range === one)))
    await query("INSERT INTO closed_days (flat_id, first_night, last_night, closed_by, closed_at) VALUES ($1, $2, $3, 'calendar', $4)", [flat, ...range.split(' '), now()]);
  await query('UPDATE calendars SET read_at = $2 WHERE flat_id = $1', [flat, now()]);
}

const queue = calendars.values();
await Promise.all(Array.from({ length: 20 }, async () => {
  for (const one of queue) await update(one);
}));
log('INFO', 'calendar', `done, calendars ${calendars.length}`);
process.exit(0);
