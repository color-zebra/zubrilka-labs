// Улики дела refunds-stand из сырого вывода. Прогон — refunds-real стенда march-2032: понедельник, 22 марта 2032 года, с 07:10 до 09:10.
// Часы у машин сдвинуты целиком, строки журналов взяты как есть.
const DAY = "2032-03-22";
const seconds = (clock) => Date.parse(`${DAY}T${clock}+03:00`) / 1000;
const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
const lines = (text) => text.split("\n").filter(Boolean);
/** Строки таблицы psql: шапка отдельно, строки отдельно. */
const table = (text) => { const all = lines(text); return { head: all.slice(0, 2), rows: all.slice(2, -1) }; };

/** Сколько строк ожидающих возвратов показывает дело и о каком возврате рассказывает журнал. */
const SHOWN = 7;
/** Возврат, которого ждёт гость из письма Жанны: первый, созданный после этой минуты. */
const ABOUT_AFTER = "07:52:00";

export default ({ read }) => {
  const minutes = lines(read("minutes.txt")).map((line) => { const [at, waiting, done] = line.split(";"); return { at: seconds(at), waiting: Number(waiting), done: Number(done) }; });
  const every = (size) => minutes.filter((_, i) => i % size === 0);
  const waiting = read("waiting.txt");
  const { head, rows } = table(waiting);
  const columns = rows.map((row) => row.split("|").map((cell) => cell.trim()));
  const about = columns.find((row) => row[2] >= ABOUT_AFTER)[1];

  const bank = lines(read("morning/bank.log")).filter((line) => line.includes("[http]"));
  const clock = (line) => line.slice(11, 19);
  const first503 = bank.findIndex((line) => line.includes(" 503 "));
  const worker = lines(read("morning/refunds-1.log"));
  const own = worker.filter((line) => line.includes(`refund=${about} `));
  const parts = [["07:10", "07:30"], ["07:30", "07:50"], ["07:50", "08:10"], ["08:10", "08:30"], ["08:30", "08:50"], ["08:50", "09:10"]];
  const inside = ([from, to]) => (line) => clock(line) >= `${from}:00` && clock(line) < `${to}:00`;
  return {
    chart: { series: { "ждут": every(5).map((one) => one.waiting), "вернули с 07:10": every(5).map((one) => one.done) } },
    jobs: { lines: [...head, ...rows.slice(0, SHOWN), `… пропущено ${rows.length - SHOWN} строк …`].join("\n") },
    "by-hand": { lines: read("by-hand.txt").trimEnd() },
    "bank-log": { lines: bank.slice(first503 - 3).join("\n") },
    "worker-log": { lines: [`$ grep 'refund=${about} ' refunds-1.log | tail -8`, ...own.slice(-8)].join("\n") },
    talon: { lines: [1, 2, 3, 4].map((i) => lines(read(`limits-${i}.txt`)).slice(0, 3)).map((part, i) => (i ? part[2] : part.join("\n"))).join("\n") },
    counts: { rows: parts.map((part) => [part.join("–"), number(worker.filter((line) => line.includes("[turn]")).filter(inside(part)).length + bank.filter(inside(part)).length), number(bank.filter(inside(part)).length), number(bank.filter(inside(part)).filter((line) => / 200$/.test(line)).length)]) },
  };
};
