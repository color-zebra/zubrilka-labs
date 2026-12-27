import { gunzipSync } from "node:zlib";
import { query } from "../../cli/db.mjs";
import { get, post } from "../../cli/http.mjs";
import { complainAboutWait, limit, neighborsWait } from "../../cli/measure.mjs";
import { swap } from "../swap.mjs";

const GOOD = ["anna@example.com", "a@b.ru", "ivan.petrov+sochi@mail.example.org", "гость@пример.рф", "x_1-2@sub.domain.co"];
const BAD = {
  "ivan.example.com": "нет @", "a@b.ru@c.ru": "две @", "a@@b.ru": "две @", "@example.com": "до @ ничего нет", "ivan@example": "после @ нет точки",
  "ivan@.example.com": "домен начинается с точки", "ivan@example.com.": "домен кончается точкой", "ivan petrov@example.com": "внутри пробел",
  "ivan@exam ple.com": "внутри пробел", "": "пустая строка",
};

/** Даты заняты нарочно: с верной почтой сервер ответит 409, и лишних броней от проверки не останется. */
const book = (guestEmail, options) =>
  post("/bookings", { flatId: 20, guestName: "Проверка", guestEmail, checkIn: "2031-07-06", checkOut: "2031-07-09" }, options);

/** Календарь: по полсотни строк на квартиру, часть пересекается. На границе — выезд и заезд в один день, это не пересечение. */
function makeCalendar(count) {
  const day = (n) => new Date(Date.UTC(2031, 7, 1) + n * 86_400_000).toISOString().slice(0, 10);
  const flats = Math.max(1, Math.round(count / 50));
  const last = new Array(flats).fill(0);
  const rows = [];
  for (let n = 0; n < count; n += 1) {
    const flatId = n % flats;
    // Раз в сто строк новая бронь начинается раньше, чем кончилась прошлая, раз в семь — через день после неё.
    const from = Math.max(0, last[flatId] + (Math.random() < 0.01 ? -1 : Math.random() < 0.14 ? 1 : 0));
    const to = from + 2 + Math.floor(Math.random() * 3);
    last[flatId] = Math.max(last[flatId], to);
    rows.push({ flatId: flatId + 1, from: day(from), to: day(to) });
  }
  // Строки приходят вперемешку, как в жизни.
  for (let i = rows.length - 1; i > 0; i -= 1) {
    const k = Math.floor(Math.random() * (i + 1));
    [rows[i], rows[k]] = [rows[k], rows[i]];
  }
  return rows;
}

/** По столько строк подряд про каждую квартиру: ни одна ни с кем не пересекается, поэтому сравнивать приходится до конца. */
const denseCalendar = (flats, perFlat) =>
  Array.from({ length: flats * perFlat }, (_, n) => {
    const day = (shift) => new Date(Date.UTC(2031, 7, 1) + (Math.floor(n / flats) + shift) * 86_400_000).toISOString().slice(0, 10);
    return { flatId: 1 + (n % flats), from: day(0), to: day(1) };
  });

function conflictsOf(rows) {
  const byFlat = Map.groupBy(rows.map((row, index) => ({ ...row, index })), ({ flatId }) => flatId);
  const found = [];
  for (const list of byFlat.values()) {
    for (const a of list) if (list.some((b) => a !== b && a.from < b.to && b.from < a.to)) found.push(a.index);
  }
  return found.sort((a, b) => a - b);
}

/** Чем ответ о пересечениях отличается от верного. */
function compareConflicts(rows, body) {
  const want = conflictsOf(rows);
  const mine = body?.conflicts;
  if (!Array.isArray(mine)) return `  В ответе нет списка conflicts.`;
  const show = (index) => `строка ${index}: квартира ${rows[index].flatId}, ${rows[index].from} — ${rows[index].to}`;
  const extra = mine.find((index) => !want.includes(index));
  if (extra !== undefined) return `  В conflicts лишняя ${show(extra)}. Она ни с кем не пересекается: выезд и заезд в один день — не пересечение.`;
  const lost = want.find((index) => !mine.includes(index));
  if (lost !== undefined) return `  В conflicts не хватает: ${show(lost)}. Пересекается с другой строкой.`;
  if (mine.some((index, i) => index !== want[i])) return "  Номера в conflicts верные, но порядок другой: раньше они шли по возрастанию, без повторов.";
  return null;
}

export default {
  title: "Сайт иногда замирает у всех",
  tasks: [
    {
      file: "bookings.ts",
      async probe() {
        const long = `${"a".repeat(26)}!`;
        const { result, ...waits } = await neighborsWait(() => book(long, { timeout: 60_000 }));
        const wait = complainAboutWait(waits, `сервер проверял почту «${long}»`);
        if (wait) return [wait];
        if (result.status !== 400) return [`  Почта «${long}» принята, хотя в ней нет @.`];
        for (const email of GOOD) {
          const { status } = await book(email);
          if (status === 400) return [`  Почта «${email}» верная, а сервер её не принял.`];
        }
        for (const [email, why] of Object.entries(BAD)) {
          const { status } = await book(email);
          if (status !== 400) return [`  Почта «${email}» принята, хотя ${why}. Ответ — ${status}, а нужен 400.`];
        }
        for (const text of ["a".repeat(50_000), `${"a.".repeat(25_000)}@`, `a@${"b.".repeat(25_000)}`, `${"a@".repeat(25_000)}`]) {
          const { status, ms } = await book(text, { timeout: 4000 });
          if (status === 0 || ms > limit(500)) return [`  Строка из пятидесяти тысяч знаков («${text.slice(0, 6)}…») заняла сервер ${status === 0 ? "больше чем на четыре секунды" : `на ${ms} мс`}.`];
          if (status !== 400) return [`  Строка «${text.slice(0, 6)}…» из пятидесяти тысяч знаков принята за почту.`];
        }
        return [];
      },
      right: [
        "function isEmail(text: string) {\n  return /^[^\\s@]+@[^\\s@.]+(\\.[^\\s@.]+)+$/.test(text);\n}",
      ],
      wrong: [
        "function isEmail(text: string) {\n  if (text.length > 100) return false;\n  return /^([a-z0-9]+[._-]?)+@[a-z0-9-]+(\\.[a-z0-9-]+)+$/i.test(text);\n}",
        "function isEmail(text: string) {\n  return text.includes('@');\n}",
        "function isEmail(text: string) {\n  return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(text);\n}",
        swap(["  if (/\\s/.test(text)) return false;\n", ""]),
        swap([" || rest.length > 0", ""]),
      ],
    },
    {
      file: "calendar.ts",
      async probe() {
        const rows = makeCalendar(6000);
        const { result, ...waits } = await neighborsWait(() => post("/hosts/2/calendar", { rows }, { timeout: 60_000 }));
        const wait = complainAboutWait(waits, "сервер разбирал календарь из 6000 строк");
        if (result.status !== 201) return [`  На календарь из 6000 строк сервер ответил ${result.status || result.error}.`];
        const wrong = compareConflicts(rows, result.body);
        if (wrong || wait) return [wrong, wait];
        const border = [
          { flatId: 1, from: "2031-08-01", to: "2031-08-04" }, { flatId: 1, from: "2031-08-04", to: "2031-08-06" },
          { flatId: 2, from: "2031-08-02", to: "2031-08-05" }, { flatId: 1, from: "2031-08-01", to: "2031-08-04" },
          // Длинная бронь накрывает две короткие, а те друг друга не касаются: сравнить соседние по дате мало.
          { flatId: 3, from: "2031-08-01", to: "2031-08-20" }, { flatId: 3, from: "2031-08-05", to: "2031-08-06" }, { flatId: 3, from: "2031-08-10", to: "2031-08-12" },
        ];
        const small = compareConflicts(border, (await post("/hosts/2/calendar", { rows: border })).body);
        if (small) return [small];
        const empty = await post("/hosts/2/calendar", { rows: [] });
        return empty.status === 201 && empty.body.conflicts?.length === 0 ? [] : [`  На пустой календарь сервер ответил ${empty.status}, а раньше отвечал 201 и пустым списком.`];
      },
      right: [
        // Отсортировали по дате и помнят бронь, которая кончается позже всех.
        `function findConflicts(rows: BusyRow[]) {
  const order = [...rows.keys()].sort((a, b) => rows[a].flatId - rows[b].flatId || (rows[a].from < rows[b].from ? -1 : 1));
  const found = new Set<number>();
  let last = order[0];
  for (const index of order.slice(1)) {
    if (rows[index].flatId !== rows[last].flatId) last = index;
    else {
      if (rows[index].from < rows[last].to) found.add(last).add(index);
      if (rows[index].to > rows[last].to) last = index;
    }
  }
  return [...found].sort((a, b) => a - b);
}`,
        // Тот же счёт, но с настоящими паузами.
        `async function findConflicts(rows: BusyRow[]) {
  const conflicts: number[] = [];
  for (const [index, row] of rows.entries()) {
    if (index % 50 === 0) await new Promise(setImmediate);
    if (rows.some((other, i) => i !== index && row.from < other.to && other.from < row.to && other.flatId === row.flatId)) conflicts.push(index);
  }
  return conflicts;
}

@Post(':id/calendar')
async upload(@Param('id', ParseIntPipe) id: number, @Body() body: { rows: BusyRow[] }) {
  return { hostId: id, rows: body.rows.length, conflicts: await findConflicts(body.rows) };
}`,
        // Рабочий поток.
        `import { Worker } from 'node:worker_threads';

function findConflicts(rows: BusyRow[]) {
  const code = \`const { parentPort, workerData: rows } = require('node:worker_threads');
    parentPort.postMessage(rows.flatMap((row, i) => rows.some((other, k) => k !== i && row.from < other.to && other.from < row.to && other.flatId === row.flatId) ? [i] : []));\`;
  return new Promise((resolve, reject) => {
    const worker = new Worker(code, { eval: true, workerData: rows });
    worker.once('message', resolve);
    worker.once('error', reject);
  });
}

@Post(':id/calendar')
async upload(@Param('id', ParseIntPipe) id: number, @Body() body: { rows: BusyRow[] }) {
  return { hostId: id, rows: body.rows.length, conflicts: await findConflicts(body.rows) };
}`,
      ],
      wrong: [
        // Отсортировали и сравнили только соседние брони.
        `function findConflicts(rows: BusyRow[]) {
  const order = [...rows.keys()].sort((a, b) => rows[a].flatId - rows[b].flatId || (rows[a].from < rows[b].from ? -1 : 1));
  const found = new Set<number>();
  for (let i = 1; i < order.length; i += 1) {
    const [a, b] = [rows[order[i - 1]], rows[order[i]]];
    if (a.flatId === b.flatId && b.from < a.to) found.add(order[i - 1]).add(order[i]);
  }
  return [...found].sort((a, b) => a - b);
}`,
        // Слово async пауз не добавляет, и await готового промиса — тоже.
        `async function findConflicts(rows: BusyRow[]) {
  const conflicts: number[] = [];
  for (const [index, row] of rows.entries()) {
    await Promise.resolve();
    if (rows.some((other, i) => i !== index && row.from < other.to && other.from < row.to && other.flatId === row.flatId)) conflicts.push(index);
  }
  return conflicts;
}

@Post(':id/calendar')
async upload(@Param('id', ParseIntPipe) id: number, @Body() body: { rows: BusyRow[] }) {
  return { hostId: id, rows: body.rows.length, conflicts: await findConflicts(body.rows) };
}`,
        swap(["row.from < rows[i].to && rows[i].from < row.to", "row.from <= rows[i].to && rows[i].from <= row.to"]),
        swap(["i !== index && ", "i < index && "]),
      ],
    },
    {
      file: "calendar.ts",
      async probe() {
        const rows = makeCalendar(20_001);
        const tooLong = await neighborsWait(() => post("/hosts/2/calendar", { rows }, { timeout: 60_000 }), 1);
        if (tooLong.result.status !== 413) return [`  На календарь из 20 001 строки сервер ответил ${tooLong.result.status || tooLong.result.error}, а нужен 413.`];
        // Строка с ошибкой: код, который сначала разбирает, а потом считает, споткнётся о неё и ответит 500.
        const broken = await post("/hosts/2/calendar", { rows: [...rows.slice(0, 20_000), null] }, { timeout: 60_000 });
        if (broken.status !== 413) return [`  В календаре из 20 001 строки последняя испорчена, и сервер ответил ${broken.status}. Нужен 413: слишком длинный календарь он не разбирает.`];
        const oneFlat = await neighborsWait(() => post("/hosts/2/calendar", { rows: denseCalendar(1, 20_000) }, { timeout: 60_000 }), 1);
        if (oneFlat.result.status !== 413) return [`  В календаре 20 000 строк, и все про одну квартиру. Сервер ответил ${oneFlat.result.status || oneFlat.result.error}, а страница квартиры тем временем открывалась ${oneFlat.wait} мс. Нужен 413: про одну квартиру — не больше 400 строк.`];
        const extra = await post("/hosts/2/calendar", { rows: [...denseCalendar(3, 400), { flatId: 2, from: "2035-01-01", to: "2035-01-02" }] });
        if (extra.status !== 413) return [`  Про квартиру 2 в календаре 401 строка, и сервер ответил ${extra.status || extra.error}. Нужен 413.`];
        const { result: exact, ...waits } = await neighborsWait(() => post("/hosts/2/calendar", { rows: denseCalendar(50, 400) }, { timeout: 60_000 }));
        if (exact.status !== 201) return [`  Ровно 20 000 строк, по 400 на квартиру — ещё можно, а сервер ответил ${exact.status || exact.error}.`];
        return [complainAboutWait(tooLong, "сервер отказывал календарю из 20 001 строки", 300), complainAboutWait(waits, "сервер разбирал самый большой из разрешённых календарей", 300)];
      },
      right: [swap(["body.rows.length > 20_000", "body.rows.length >= 20_001"])],
      wrong: [
        swap(["> 20_000", ">= 20_000"]),
        swap(["count > 400", "count >= 400"]),
        // Предел только на весь календарь.
        swap(["count > 400", "count > 20_000"]),
        // Одинаковые квартиры считают, только если строки стоят подряд.
        swap(["perFlat.set(flatId, count);", "perFlat.clear();\n    perFlat.set(flatId, count);"]),
        swap(["  if (body.rows.length > 20_000)", "  findConflicts(body.rows);\n  if (body.rows.length > 20_000)"]),
      ],
    },
    {
      file: "exports.ts",
      async probe() {
        const { result, ...waits } = await neighborsWait(() => get("/exports/bookings.json.gz", { raw: true, timeout: 60_000 }));
        if (result.status !== 200) return [`  Выгрузка ответила ${result.status || result.error}.`];
        let text;
        try {
          text = gunzipSync(result.body).toString("utf8");
        } catch {
          return ["  Ответ не распаковывается: это больше не gzip."];
        }
        const [{ text: want }] = await query("SELECT json_agg(b)::text AS text FROM bookings AS b");
        if (text !== want) return ["  Внутри архива не то, что было раньше."];
        if (result.body.length > want.length / 4) return ["  Архив стал в разы больше прежнего: сжатие потерялось."];
        return [complainAboutWait(waits, "сервер сжимал выгрузку", 140)];
      },
      right: [
        `import { Readable } from 'node:stream';
import { createGzip, gzip } from 'node:zlib';

@Get('bookings.json.gz')
@Header('content-type', 'application/gzip')
async bookings() {
  const { rows } = await pool.query(\`SELECT json_agg(b)::text AS text FROM bookings AS b\`);
  return new StreamableFile(Readable.from([Buffer.from(rows[0].text)]).pipe(createGzip({ level: 9 })));
}`,
      ],
      wrong: [
        `import { gzipSync } from 'node:zlib';

const zip = (text: string, options: object) =>
  new Promise<Buffer>((resolve) => resolve(gzipSync(text, options)));`,
        `import { gzipSync } from 'node:zlib';

const zip = async (text: string, options: object) => gzipSync(text, options);`,
        // Сжимает слабее и быстрее, но по-прежнему в главном потоке.
        `import { gzipSync } from 'node:zlib';

const zip = async (text: string, options: object) => gzipSync(text, { ...options, level: 1 });`,
      ],
    },
  ],
};
