import { randomBytes } from "node:crypto";
import { query, serverQueries } from "../../cli/db.mjs";
import { download, get, keeper, upload } from "../../cli/http.mjs";
import { until } from "../../cli/measure.mjs";
import { sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

const MB = 1024 * 1024;
const text = async (view) => Buffer.from((await query(`SELECT string_agg(line || chr(10), '' ORDER BY id) AS text FROM ${view}`))[0].text);
const memory = () => keeper("GET /memory");
const mb = (bytes) => (bytes / 1e6).toFixed(1);

/** Чем скачанный файл отличается от нужного. */
function difference({ status, body, complete }, wanted) {
  if (status !== 200) return `ответ ${status}`;
  if (!complete) return `соединение оборвалось на ${mb(body.length)} МБ из ${mb(wanted.length)}`;
  if (body.length !== wanted.length) return `в нём ${mb(body.length)} МБ, а должно быть ${mb(wanted.length)}`;
  return body.equals(wanted) ? null : "длина верная, а строки другие или стоят не по порядку номеров";
}

const page = () => get("/flats/20", { timeout: 3000 });
const failed = ({ status, error, ms }) => (status === 200 ? null : `${status || error} через ${ms} мс`);

/** Ждёт, пока сервер прочитает из базы всё, что собирался: верный ждёт получателей, а неверный торопится дочитать файл. */
async function serverIsDone() {
  let quiet = 0;
  await until(async () => {
    quiet = (await serverQueries()).some(({ state }) => state === "active") ? 0 : quiet + 1;
    return quiet >= 4;
  }, 15_000, 100);
}

const photos = async () => (await keeper("GET /photos")).names.sort().join(", ");
const PHOTOS = "1.jpg, 2.jpg, 3.jpg";

export default {
  title: "Пятеро скачали выписку, и сервер упал",
  tasks: [
    {
      file: "exports.ts",
      async probe() {
        const wanted = await text("statement_lines");
        const one = difference(await (await download("/exports/statement.csv")).finish(), wanted);
        if (one) return [`  Один человек скачал выписку: ${one}.`];
        const before = (await memory()).peak;
        const people = await Promise.all(Array.from({ length: 12 }, () => download("/exports/statement.csv").catch(() => null)));
        if (people.includes(null)) return ["  Двенадцать человек стали качать выписку, и часть из них не получила даже начала."];
        await serverIsDone();
        const trouble = failed(await page());
        const files = await Promise.all(people.map((person) => person.finish()));
        const broken = files.map((file) => difference(file, wanted)).find(Boolean);
        const { peak } = await memory();
        if (broken) return [`  Двенадцать человек качали выписку одновременно. У одного из них: ${broken}.`];
        return [
          trouble && `  Двенадцать человек медленно качают выписку, а страница квартиры не открылась: ${trouble}.`,
          peak - before > 120 && `  Двенадцать человек качали выписку одновременно, и память процесса выросла с ${before} до ${peak} МБ. Файл весит ${mb(wanted.length)} МБ, но держать его целиком серверу незачем.`,
        ];
      },
      right: [
        // Поток, которым распоряжается сам NestJS.
        `import { Readable } from 'node:stream';

@Get('statement.csv')
statement() {
  return new StreamableFile(Readable.from(statementLines()), { type: 'text/csv' });
}`,
        // Пишет сам и ждёт, пока получатель освободится.
        `@Get('statement.csv')
async statement(@Res() res: Response) {
  res.type('text/csv');
  const gone = new AbortController();
  res.on('close', () => gone.abort());
  for await (const text of statementLines()) {
    if (!res.write(text)) await once(res, 'drain', { signal: gone.signal });
  }
  res.end();
}`,
      ],
      wrong: [
        // Отдаёт частями, но прочитал всё сразу.
        `async function* statementLines() {
  const { rows } = await pool.query('SELECT line FROM statement_lines ORDER BY id');
  for (const { line } of rows) yield \`\${line}\\n\`;
}`,
        // Не ждёт получателя.
        `@Get('statement.csv')
async statement(@Res() res: Response) {
  res.type('text/csv');
  for await (const text of statementLines()) res.write(text);
  res.end();
}`,
        // Одно соединение на всю загрузку.
        `async function* statementLines() {
  const client = await pool.connect();
  try {
    let last = 0;
    for (;;) {
      const { rows } = await client.query('SELECT id, line FROM statement_lines WHERE id > $1 ORDER BY id LIMIT 1000', [last]);
      if (rows.length === 0) return;
      last = rows.at(-1).id;
      yield rows.map(({ line }) => \`\${line}\\n\`).join('');
    }
  } finally {
    client.release();
  }
}`,
        // Первая тысяча вместо всех.
        swap(["  for (;;) {", "  for (let n = 0; n < 1; n += 1) {"]),
        // Без порядка порции могут пересечься: здесь порядок просто другой.
        swap(["last = rows.at(-1).id;", "last += 1000;"], ["       LIMIT 1000", "       LIMIT 1001"]),
      ],
    },
    {
      file: "exports.ts",
      async probe() {
        const wanted = await text("payout_lines");
        const one = difference(await (await download("/exports/payouts.csv")).finish(), wanted);
        if (one) return [`  Один человек скачал выплаты: ${one}.`];

        // Человек читает медленно, и посреди файла соединение сервера с базой обрывается.
        const slow = await download("/exports/payouts.csv");
        await sleep(300);
        const cut = await query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND application_name <> 'lab' AND backend_type = 'client backend'");
        const short = await slow.finish();
        if (cut.length > 0 && short.complete && short.body.length < wanted.length) {
          return [`  Посреди загрузки база оборвала соединение. Человек получил ${mb(short.body.length)} МБ из ${mb(wanted.length)}, а загрузка закончилась как успешная.`];
        }
        const alive = failed(await page());
        if (alive) return [`  База оборвала соединение посреди загрузки, и после этого страница квартиры не открывается: ${alive}.`];

        for (let round = 0; round < 2; round += 1) {
          const people = await Promise.all(Array.from({ length: 8 }, () => download("/exports/payouts.csv").catch(() => null)));
          await sleep(200);
          for (const person of people) person?.leave();
          await sleep(200);
        }
        const busy = async () => (await serverQueries()).filter(({ state }) => state !== "idle").length;
        await until(async () => (await busy()) === 0, 2000);
        const left = await busy();
        const trouble = failed(await page());
        return [
          left > 0 && `  Шестнадцать человек начали качать выплаты и ушли на середине. Через две секунды ${left} соединений с базой всё ещё заняты их файлами.`,
          trouble && `  После них страница квартиры не открывается: ${trouble}.`,
        ];
      },
      right: [
        `import { Readable } from 'node:stream';

@Get('payouts.csv')
payouts() {
  return new StreamableFile(Readable.from(payoutLines()), { type: 'text/csv' });
}`,
        `@Get('payouts.csv')
async payouts(@Res() res: Response) {
  res.type('text/csv');
  const gone = new AbortController();
  res.on('close', () => gone.abort());
  try {
    for await (const text of payoutLines()) {
      if (!res.write(text)) await once(res, 'drain', { signal: gone.signal });
    }
    res.end();
  } catch (error) {
    console.error('Файл выплат не дописан:', error);
    res.destroy();
  }
}`,
      ],
      wrong: [
        // Обрыв базы виден, а ушедшие по-прежнему держат соединения.
        `@Get('payouts.csv')
async payouts(@Res() res: Response) {
  res.type('text/csv');
  try {
    for await (const text of payoutLines()) {
      if (!res.write(text)) await once(res, 'drain');
    }
    res.end();
  } catch (error) {
    res.destroy();
  }
}`,
        // Ушедших отпускает, а короткий файл выдаёт за целый.
        `@Get('payouts.csv')
async payouts(@Res() res: Response) {
  res.type('text/csv');
  const gone = new AbortController();
  res.on('close', () => gone.abort());
  try {
    for await (const text of payoutLines()) {
      if (!res.write(text)) await once(res, 'drain', { signal: gone.signal });
    }
  } catch (error) {
    console.error('Файл выплат не дописан:', error);
  }
  res.end();
}`,
        // Забытый await: ошибку никто не ловит.
        swap(["await pipeline(", "pipeline("]),
      ],
    },
    {
      file: "photos.ts",
      async probe() {
        const missing = await get("/photos/999", { timeout: 3000 });
        if (missing.status !== 404) return [`  На запрос фотографии, которой нет, пришло: ${missing.status || missing.error}. А нужен ответ 404.`];
        const good = await get("/photos/1", { raw: true });
        if (good.status !== 200 || good.body.length !== 8e6) return [`  Фотография 1 весит 8 МБ, а пришло ${mb(good.body?.length ?? 0)} МБ, ответ ${good.status || good.error}.`];
        if (!/^image\/jpeg/.test(good.headers["content-type"])) return [`  Тип ответа должен остаться image/jpeg, а пришёл ${good.headers["content-type"]}.`];
        for (let round = 0; round < 8; round += 1) {
          const people = await Promise.all(Array.from({ length: 25 }, () => download("/photos/1").catch(() => null)));
          for (const person of people) person?.leave();
        }
        await until(async () => (await keeper("GET /photos")).open.length === 0, 2000);
        const { open } = await keeper("GET /photos");
        return [open.length > 0 && `  Двести человек начали качать фотографию и ушли на середине. Через две секунды у сервера всё ещё открыто файлов: ${open.length}.`];
      },
      right: [
        // Express умеет отдавать файлы сам.
        `@Get(':id')
photo(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
  res.type('image/jpeg');
  res.sendFile(fileOf(id), (error) => {
    if (error && !res.headersSent) res.status(404).json({ message: 'Фотографии нет' });
  });
}`,
        // Закрывает файл сам, когда человек ушёл.
        `@Get(':id')
photo(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
  const file = createReadStream(fileOf(id));
  file.on('error', () => res.status(404).json({ message: 'Фотографии нет' }));
  file.on('open', () => res.type('image/jpeg'));
  res.on('close', () => file.destroy());
  file.pipe(res);
}`,
      ],
      wrong: [
        // Ошибку ловит, а файлы ушедших не закрывает.
        `@Get(':id')
photo(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
  res.type('image/jpeg');
  createReadStream(fileOf(id))
    .on('error', () => res.status(404).json({ message: 'Фотографии нет' }))
    .pipe(res);
}`,
        // Файлы закрывает, а нет файла — падает или отвечает пятисотой.
        `@Get(':id')
async photo(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
  res.type('image/jpeg');
  await pipeline(createReadStream(fileOf(id)), res);
}`,
        swap(["await pipeline(", "pipeline("]),
      ],
    },
    {
      file: "photos.ts",
      async probe() {
        const limit = 20 * MB;
        const whole = randomBytes(limit);
        const send = async (path, body, length = body.length) => {
          const guest = upload(path, length);
          for (let at = 0; at < body.length; at += MB) await Promise.race([guest.write(body.subarray(at, at + MB)), guest.answer]);
          guest.end();
          return guest.answer;
        };
        const now = async (id) => (await get(`/photos/${id}`, { raw: true, timeout: 5000 })).body;

        const fits = await send("/photos/2", whole);
        if (fits.status !== 200) return [`  Фотография ровно в 20 МБ не загрузилась: ${fits.status || fits.error}.`];
        if (!(await now(2))?.equals(whole)) return ["  Загрузили фотографию в 20 МБ, а скачалась другая."];

        // Файл больше предела, и отправитель честно назвал размер.
        const heavy = upload("/photos/2", limit + 1);
        // Только начало: сервер, который отказал и закрыл соединение, не должен оборвать нас раньше, чем мы прочтём отказ.
        heavy.write(whole.subarray(0, 1000));
        const big = await Promise.race([heavy.answer, sleep(2000)]);
        heavy.leave();
        if (!big) return ["  Файл на один байт больше 20 МБ, и размер назван в заголовке. Передано только начало файла, прошло две секунды, а отказа всё нет."];
        if (big.status !== 413) return [`  Файл на один байт больше 20 МБ, и размер назван в заголовке. Ответ: ${big.status || big.error}, а нужен 413.`];
        if (!(await now(2))?.equals(whole)) return ["  Слишком большой файл не приняли, но прежняя фотография испортилась."];

        // Размер не назван, и конца не видно.
        const endless = upload("/photos/3");
        endless.write(whole);
        endless.write(Buffer.alloc(2 * MB));
        const stopped = await Promise.race([endless.answer, sleep(3000)]);
        endless.leave();
        if (!stopped) return ["  Отправитель не назвал размер, передал уже 22 МБ и продолжает. Через три секунды сервер всё ещё его слушает."];
        if (![0, 413].includes(stopped.status)) return [`  Отправитель не назвал размер и передал больше 20 МБ. Ответ: ${stopped.status}, а нужен 413 или обрыв.`];

        // Связь пропала на середине.
        const lost = upload("/photos/2", limit);
        await lost.write(whole.subarray(0, 10 * MB));
        await sleep(200);
        lost.leave();
        const clean = await until(async () => (await photos()) === PHOTOS, 2000);
        const left = await photos();
        if (!clean && PHOTOS.split(", ").some((name) => !left.includes(name))) return [`  Загрузку новой фотографии оборвали на середине, и прежняя пропала. В папке осталось: ${left}.`];
        if (!clean) return [`  Загрузку оборвали на середине. Прошло две секунды, а в папке лежит: ${left}. Должны быть только ${PHOTOS}.`];
        if (!(await now(2))?.equals(whole)) return ["  Загрузку новой фотографии оборвали на середине, и прежняя испортилась."];

        // Пятеро с медленной связью: у всех отправлено почти всё, и никто не закончил.
        const before = (await memory()).peak;
        const people = Array.from({ length: 5 }, (_, n) => upload(`/photos/${1 + (n % 3)}`, limit));
        for (let at = 0; at < 19; at += 1) await Promise.all(people.map((person) => person.write(whole.subarray(at * MB, (at + 1) * MB))));
        await sleep(300);
        const during = await memory();
        await Promise.all(people.map((person) => (person.write(whole.subarray(19 * MB)), person.end(), person.answer)));
        const peak = Math.max(during.peak, (await memory()).peak);
        return [
          peak - before > 60 && `  Пятеро одновременно загружали по 20 МБ, и память процесса выросла с ${before} до ${peak} МБ. Держать файлы в памяти серверу незачем.`,
          (await photos()) !== PHOTOS && `  После загрузок в папке лежит: ${await photos()}. Должны быть только ${PHOTOS}.`,
        ];
      },
      right: [
        // Считает байты в потоке и уносит хвост в finally.
        `@Put(':id')
async upload(@Param('id', ParseIntPipe) id: number, @Req() req: Request) {
  const tooBig = new PayloadTooLargeException('Не больше 20 МБ');
  if (Number(req.headers['content-length'] ?? 0) > PHOTO_LIMIT) throw tooBig;
  const part = partOf(id);
  let size = 0;
  req.on('data', (chunk: Buffer) => {
    size += chunk.length;
    if (size > PHOTO_LIMIT) req.destroy(tooBig);
  });
  try {
    await pipeline(req, createWriteStream(part));
    await rename(part, fileOf(id));
  } finally {
    await rm(part, { force: true });
  }
  return { id };
}`,
      ],
      wrong: [
        // В памяти, но с верным пределом.
        `@Put(':id')
async upload(@Param('id', ParseIntPipe) id: number, @Req() req: Request) {
  if (Number(req.headers['content-length']) > PHOTO_LIMIT) throw new PayloadTooLargeException('Не больше 20 МБ');
  const chunks: Buffer[] = [];
  for await (const chunk of upToLimit(req)) chunks.push(chunk);
  await writeFile(fileOf(id), Buffer.concat(chunks));
  return { id };
}`,
        // Верит заголовку, а без него принимает сколько угодно.
        swap(["pipeline(upToLimit(req), ", "pipeline(req, "]),
        // Пишет сразу поверх прежней фотографии.
        swap(["const part = partOf(id);", "const part = fileOf(id);"]),
        // Хвост остаётся.
        swap(["    await rm(part, { force: true });\n", ""]),
        // Ошибка на один байт.
        swap(["if (size > PHOTO_LIMIT)", "if (size >= PHOTO_LIMIT)"]),
        swap(["  if (Number(req.headers['content-length']) > PHOTO_LIMIT) {\n    throw new PayloadTooLargeException('Не больше 20 МБ');\n  }\n", ""]),
      ],
    },
  ],
};
