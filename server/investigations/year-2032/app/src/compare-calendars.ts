import { query } from './db/db.ts';

// Дежурный сверяет календари «Тихого дома» по новому адресу с тем, что закрыто у нас. Ничего не меняет.
const date = (text: string) => `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
const spread = (from: string, to: string) => {
  const list: string[] = [];
  for (let day = Date.parse(from); day <= Date.parse(to); day += 86_400_000) list.push(new Date(day).toISOString().slice(0, 10));
  return list;
};
const [today] = process.argv.slice(2);
const total = { calendars: 0, extra: 0, extraNights: 0, hidden: 0, hiddenNights: 0, twice: 0 };
for (const { flat, url } of await query("SELECT flat_id AS flat, url FROM calendars WHERE url LIKE 'https://tihiy-dom.example/%' ORDER BY flat_id")) {
  const answer = await fetch(`http://reader:3000/?url=${encodeURIComponent(`https://cal.tihiy-dom.example/${url.match(/\d+/)![0]}.ics`)}`);
  if (!answer.ok) throw new Error(`${flat}: ${answer.status}`);
  const theirs = new Set([...(await answer.text()).matchAll(/DTSTART;VALUE=DATE:(\d{8})\r?\nDTEND;VALUE=DATE:(\d{8})/g)].flatMap(([, from, to]) => spread(date(from!), date(to!)).slice(0, -1)).filter((one) => one >= today!));
  const closed = await query('SELECT first_night::text AS "from", last_night::text AS "to", closed_by AS by FROM closed_days WHERE flat_id = $1', [flat]);
  const nights = (by: (one: string) => boolean) => new Set(closed.filter((one) => by(one.by)).flatMap((one) => spread(one.from, one.to)).filter((one) => one >= today!));
  const [ours, all, sold] = [nights((by) => by === 'calendar'), nights(() => true), nights((by) => by === 'booking')];
  const extra = [...ours].filter((one) => !theirs.has(one));
  const hidden = [...theirs].filter((one) => !all.has(one));
  const twice = [...theirs].filter((one) => sold.has(one));
  total.calendars += 1;
  if (extra.length) total.extra += 1;
  if (hidden.length) total.hidden += 1;
  total.extraNights += extra.length;
  total.hiddenNights += hidden.length;
  if (twice.length) total.twice += 1;
  console.log(`flat=${flat} closed for nothing ${extra.length}, open but taken there ${hidden.length}, sold twice ${twice.length}`);
}
console.log(`calendars ${total.calendars}: closed for nothing ${total.extraNights} nights in ${total.extra} flats, open but taken there ${total.hiddenNights} nights in ${total.hidden} flats, sold twice in ${total.twice} flats`);
process.exit(0);
