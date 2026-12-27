import { query, serverQueries, whileLocked, whileSlow } from "../../cli/db.mjs";
import { get, neighbors, post, setNeighbor } from "../../cli/http.mjs";
import { limit, until } from "../../cli/measure.mjs";
import { sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

const flat = (n) => ({ hostId: 2, title: `Проверка ${n}`, address: "Роз, 5", price: 4000 });
const MAP = "/flats/map?south=43.5&north=43.7&west=39.7&east=39.9";
const said = ({ status, ms, error }) => (status ? `${status} через ${ms} мс` : `не дождались ответа за ${ms} мс (${error})`);

/** Сервер отпустил базу: ни занятых соединений, ни работающих запросов. */
const isBaseFree = async () => (await serverQueries()).every(({ state }) => state === "idle");

async function suggestAnswers503(mode, what) {
  await setNeighbor("addresses", { mode });
  const answer = await get("/addresses?q=Роз", { timeout: 8000 });
  if (answer.status === 0) return `  Сервис адресов ${what}, и подсказка так и не ответила: ждали ${answer.ms} мс.`;
  if (answer.status !== 503) return `  Сервис адресов ${what}, и подсказка ответила ${answer.status}. Нужен 503.`;
  if (answer.ms > 1000 + limit(700)) return `  Сервис адресов ${what}, и подсказка отвечала ${answer.ms} мс. Срок — секунда.`;
  if (mode === "молчит" && answer.ms < 700) return `  Сервис адресов ${what}, и подсказка сдалась через ${answer.ms} мс. Срок — секунда: медленному ответу тоже надо дать шанс.`;
  return null;
}

export default {
  title: "Сервис адресов молчит, а лежит всё",
  tasks: [
    {
      file: "flats.ts",
      async probe() {
        await setNeighbor("addresses", { mode: "молчит" });
        const hosts = Array.from({ length: 12 }, (_, n) => post("/flats", flat(n), { timeout: 60_000 }));
        await sleep(700);
        const page = await get("/flats/20", { timeout: 3000 });
        const busy = (await serverQueries()).filter(({ state }) => state === "idle in transaction").length;
        await setNeighbor("addresses", { mode: "отвечает" });
        await Promise.all(hosts);
        if (page.status !== 200) return [`  Сервис адресов молчит, 12 хозяев добавляют квартиры. Страница квартиры не открылась: ${said(page)}.`];
        if (busy > 0) return [`  Сервис адресов молчит, а ${busy} соединений держат открытую транзакцию и ждут его.`];

        const good = await post("/flats", flat("с адресом"));
        if (good.status !== 201) return [`  Сервис адресов работает, а квартира не добавилась: ${said(good)}.`];
        const [saved] = await query("SELECT address FROM flats WHERE id = $1", [good.body.id]);
        if (saved?.address !== "г. Сочи, Роз, 5") return [`  В базе адрес «${saved?.address}», а сервис адресов исправил его на «г. Сочи, Роз, 5».`];

        await setNeighbor("addresses", { mode: "отказывает" });
        const refused = await post("/flats", flat("без адреса"));
        const [left] = await query("SELECT count(*)::integer AS n FROM flats WHERE title = 'Проверка без адреса'");
        if (refused.status === 201 || left.n > 0) return [`  Сервис адресов отказал, а квартира ${left.n > 0 ? "всё равно осталась в базе" : "ответила 201"}. Без проверенного адреса её добавлять нельзя.`];
        return [];
      },
      right: [
        `@Post()
async create(@Body() body: NewFlat) {
  const address = await checkAddress(body.address);
  const { rows } = await pool.query(
    \`INSERT INTO flats (host_id, title, city, address, price_per_night, lat, lng)
     VALUES ($1, $2, 'Сочи', $3, $4, 43.6, 39.7)
     RETURNING id, address\`,
    [body.hostId, body.title, address, body.price],
  );
  return rows[0];
}`,
      ],
      wrong: [
        // Соединение взяли раньше, хотя транзакцию ещё не начали.
        swap(["  const address = await checkAddress(body.address);\n  const client = await pool.connect();", "  const client = await pool.connect();\n  const address = await checkAddress(body.address);"]),
        // Сначала записали, потом спросили.
        `@Post()
async create(@Body() body: NewFlat) {
  const { rows } = await pool.query(
    \`INSERT INTO flats (host_id, title, city, address, price_per_night, lat, lng)
     VALUES ($1, $2, 'Сочи', $3, $4, 43.6, 39.7)
     RETURNING id\`,
    [body.hostId, body.title, body.address, body.price],
  );
  const address = await checkAddress(body.address);
  await pool.query('UPDATE flats SET address = $1 WHERE id = $2', [address, rows[0].id]);
  return { id: rows[0].id, address };
}`,
        // Соединений больше — беда та же, только позже. Двенадцати хозяев такой пул переживёт, поэтому считаем транзакции.
        (solution) => `${swap(["  const address = await checkAddress(body.address);\n  const client = await pool.connect();", "  const client = await pool.connect();"], ["    await client.query('BEGIN');\n", "    await client.query('BEGIN');\n    const address = await checkAddress(body.address);\n"])(solution).trim()}\n\n// database.ts\nexport const pool = new pg.Pool({ max: 30 });`,
        swap(["await checkAddress(body.address)", "await checkAddress(body.address).catch(() => body.address)"]),
      ],
    },
    {
      file: "addresses.ts",
      async probe() {
        const good = await get("/addresses?q=Роз");
        if (good.status !== 200 || good.body?.[0] !== "г. Сочи, ул. Роз") return [`  Сервис адресов здоров, а подсказка ответила ${said(good)}: ${JSON.stringify(good.body)}.`];
        const problems = [
          await suggestAnswers503("молчит", "молчит"),
          await suggestAnswers503("замолкает", "начал отвечать и замолчал на полуслове"),
          await suggestAnswers503("обрывает", "оборвал ответ"),
          await suggestAnswers503("отказывает", "ответил ошибкой 500"),
        ].filter(Boolean);
        if (problems.length > 0) return problems.slice(0, 2);
        await setNeighbor("addresses", { mode: "отвечает", delay: 500 });
        const slow = await get("/addresses?q=Роз");
        if (slow.status !== 200) return [`  Сервис адресов ответил через полсекунды, это ещё в срок, а подсказка — ${said(slow)}.`];
        return [];
      },
      right: [
        // Срок через свой таймер, снятый только после тела.
        `@Get()
async suggest(@Query('q') q: string) {
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), 1000);
  try {
    const answer = await fetch(\`\${ADDRESSES}?q=\${encodeURIComponent(q)}\`, { signal: late.signal });
    if (!answer.ok) throw new Error();
    return await answer.json();
  } catch {
    throw new ServiceUnavailableException('Подсказка не работает');
  } finally {
    clearTimeout(timer);
  }
}`,
      ],
      wrong: [
        // Срок только до заголовков.
        `@Get()
async suggest(@Query('q') q: string) {
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), 1000);
  try {
    const answer = await fetch(\`\${ADDRESSES}?q=\${encodeURIComponent(q)}\`, { signal: late.signal });
    clearTimeout(timer);
    if (!answer.ok) throw new Error();
    return await answer.json();
  } catch {
    throw new ServiceUnavailableException('Подсказка не работает');
  }
}`,
        // Без await ошибка чтения тела проходит мимо catch.
        swap(["return await answer.json()", "return answer.json()"]),
        swap(["timeout(1000)", "timeout(3000)"]),
        swap(["timeout(1000)", "timeout(200)"]),
        swap(["    if (!answer.ok) throw new Error(`ответ ${answer.status}`);\n", ""]),
        swap(["  } catch {\n    throw new ServiceUnavailableException('Подсказка не работает');\n  }", "  } finally {\n  }"]),
      ],
    },
    {
      file: "addresses.ts",
      async probe() {
        await setNeighbor("addresses", { mode: "молчит" });
        const leave = new AbortController();
        const visit = get("/addresses?q=Роз", { signal: leave.signal });
        const asked = await until(async () => (await neighbors("state")).addresses.open === 1, 1000, 20);
        if (!asked) return ["  Гость ждёт подсказку, а сервис адресов её запроса так и не увидел."];
        leave.abort();
        await visit;
        const gone = performance.now();
        await until(async () => (await neighbors("state")).addresses.open === 0, 4000, 20);
        const after = Math.round(performance.now() - gone);
        if (after > limit(350)) return [`  Гость ушёл, а сервер ждал сервис адресов ещё ${after} мс.`];
        const late = await suggestAnswers503("молчит", "молчит");
        if (late) return [late];
        await setNeighbor("addresses", { mode: "отвечает" });
        const good = await get("/addresses?q=Роз");
        return good.status === 200 && good.body.length > 0 ? [] : [`  Сервис адресов здоров, гость никуда не уходил, а подсказка ответила ${said(good)}.`];
      },
      right: [
        swap(["res.on('close', () => gone.abort());", "const timer = setTimeout(() => gone.abort(), 1000);\n  res.on('close', () => { clearTimeout(timer); gone.abort(); });"], ["AbortSignal.any([gone.signal, AbortSignal.timeout(1000)])", "gone.signal"]),
      ],
      wrong: [
        swap(["AbortSignal.any([gone.signal, AbortSignal.timeout(1000)])", "AbortSignal.timeout(1000)"]),
        swap(["AbortSignal.any([gone.signal, AbortSignal.timeout(1000)])", "gone.signal"]),
        swap(["res.on('close'", "res.on('finish'"]),
      ],
    },
    {
      file: "database.ts",
      async probe() {
        const well = await get(MAP);
        if (well.status !== 200 || !(well.body.length > 0)) return [`  Поиск по карте на здоровой базе: ${said(well)}.`];
        const problem = await whileSlow("bookings", async () => {
          const visit = get(MAP, { timeout: 8000 });
          await sleep(1300);
          const early = (await serverQueries()).some(({ state, query: text }) => state === "active" && text.includes("lat BETWEEN"));
          const answer = await visit;
          await sleep(200);
          const working = (await serverQueries()).filter(({ state, query: text }) => state === "active" && text.includes("lat BETWEEN"));
          if (answer.status !== 503) return `  База считает ответ шесть секунд, и поиск по карте: ${said(answer)}. Нужен 503 через 2 секунды.`;
          if (answer.ms > 2000 + limit(900)) return `  Поиск по карте сдался только через ${answer.ms} мс. Срок — 2 секунды.`;
          if (!early || answer.ms < 1700) return `  Поиск по карте сдался через ${answer.ms} мс, а срок у него — 2 секунды.`;
          if (working.length > 0) return `  Человек получил 503, а база всё ещё выполняет его запрос: ${Math.round(working[0].ms)} мс.`;
          return null;
        });
        if (problem) return [problem];
        if (!(await until(isBaseFree, 2000))) return ["  Поиск закончился, а его соединение с базой так и не освободилось."];
        const again = await get(MAP);
        return again.status === 200 ? [] : [`  База ожила, а поиск по карте: ${said(again)}.`];
      },
      right: [
        // Срок только этому запросу.
        `export const pool = new pg.Pool({ max: 10, options: '-c statement_timeout=2s' });`,
      ],
      wrong: [
        swap(["statement_timeout: 2000", "query_timeout: 2000"]),
        // Срок только на ожидание замка: долгий счёт он не остановит.
        swap(["statement_timeout: 2000", "lock_timeout: 2000"]),
        swap(["statement_timeout: 2000", "statement_timeout: 2"]),
        swap(["statement_timeout: 2000", "statement_timeout: 10_000"]),
        swap(["statement_timeout: 2000", "connectionTimeoutMillis: 2000"]),
      ],
    },
    {
      file: "database.ts",
      async probe() {
        /** Десять поисков занимают все соединения, одиннадцатый гость приходит за страницей квартиры. */
        const crowd = (hold) =>
          whileLocked("bookings", async (unlock) => {
            const searches = Array.from({ length: 10 }, () => get(MAP, { timeout: 8000 }));
            await sleep(200);
            const eleventh = get("/flats?city=Сочи", { timeout: 8000 });
            await sleep(hold);
            await unlock();
            const answer = await eleventh;
            await Promise.all(searches);
            return answer;
          });
        const short = await crowd(500);
        if (short.status !== 200) return [`  Соединение освободилось через полсекунды, это ещё в срок, а гость получил ${said(short)}.`];
        const long = await crowd(1700);
        if (long.status !== 503) return [`  Все соединения заняты, и гость ждал своего: ${said(long)}. Нужен 503 через секунду.`];
        if (long.ms > 1000 + limit(500) || long.ms < 700) return [`  Все соединения заняты, и гость получил 503 через ${long.ms} мс. Срок — секунда.`];
        const after = await get("/flats?city=Сочи");
        return after.status === 200 ? [] : [`  Соединения освободились, а сервер отвечает: ${said(after)}.`];
      },
      right: [swap(["connectionTimeoutMillis: 1000", "connectionTimeoutMillis: 1_100"])],
      wrong: [
        swap(["connectionTimeoutMillis: 1000", "connectionTimeoutMillis: 100"]),
        swap(["connectionTimeoutMillis: 1000", "idleTimeoutMillis: 1000"]),
        swap(["  connectionTimeoutMillis: 1000,\n", ""]),
      ],
    },
  ],
};
