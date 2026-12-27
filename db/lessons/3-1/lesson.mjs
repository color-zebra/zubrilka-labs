import { runQuery, withDb, WORK_DB } from "../../cli/db.mjs";
import { countBy, countQueries, countQueriesOf, request, sleep } from "../../cli/http.mjs";
import { withRedis } from "../../cli/stores.mjs";
import { swap } from "../probes.mjs";

const DATES = "from=2029-09-21&to=2029-09-23";

const CHEAP = (city) => `
  SELECT a.id, a.title, a.price_per_night FROM apartments AS a
  WHERE a.city_id = ${city} AND a.published_on IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM bookings AS b
      WHERE b.apartment_id = a.id AND b.status <> 'cancelled' AND b.check_out > '2029-09-10'
        AND daterange(b.check_in, b.check_out) && daterange('2029-09-21', '2029-09-23'))
  ORDER BY a.price_per_night, a.id LIMIT 20`;

const dropKeys = (pattern) =>
  withRedis(async (client) => {
    for (const key of await client.keys(pattern)) await client.del(key);
  });

const readTtls = (pattern) =>
  withRedis(async (client) => {
    const ttls = {};
    for (const key of await client.keys(pattern)) ttls[key] = await client.ttl(key);
    return ttls;
  });

/** Замечание о сроках: у каждого ключа он обязан быть и не должен превышать нужный. */
async function wrongTtls(pattern, seconds) {
  const ttls = Object.entries(await readTtls(pattern));
  if (ttls.length === 0) return [`В Redis не появилось ни одного ключа ${pattern}.`];
  const eternal = ttls.find(([, ttl]) => ttl < 0);
  if (eternal) return [`У ключа ${eternal[0]} нет срока жизни: он останется навсегда.`];
  const long = ttls.find(([, ttl]) => ttl > seconds);
  if (long) return [`Срок ключа ${long[0]} — ${long[1]} секунд, а нужно ${seconds}.`];
  const short = ttls.find(([, ttl]) => ttl < seconds - 30);
  return short ? [`Срок ключа ${short[0]} — ${short[1]} секунд, а нужно ${seconds}.`] : [];
}

const readDb = async (sql) => withDb(WORK_DB, async (db) => (await runQuery(db, sql)).rows);

const setPrice = (id, price) => withDb(WORK_DB, (db) => db.query("UPDATE apartments SET price_per_night = $2 WHERE id = $1", [id, price]));

async function countFree({ city, from, to, rooms }) {
  const [[found, minPrice, withPets]] = await readDb(`
    SELECT count(*), min(a.price_per_night), count(*) FILTER (WHERE a.pets_allowed) FROM apartments AS a
    WHERE a.city_id = ${city} AND a.published_on IS NOT NULL AND (${rooms ?? "NULL"}::integer IS NULL OR a.rooms = ${rooms ?? "NULL"})
      AND NOT EXISTS (SELECT 1 FROM bookings AS b WHERE b.apartment_id = a.id AND b.status <> 'cancelled'
        AND b.check_out > '${from}' AND b.check_in < '${to}')`);
  return { found: Number(found), min_price: Number(minPrice), with_pets: Number(withPets) };
}

async function probeSummary() {
  await dropKeys("summary:*");
  const asked = [
    { city: 1, from: "2029-09-21", to: "2029-09-23" },
    { city: 1, from: "2029-09-21", to: "2029-09-23", rooms: 2 },
    { city: 1, from: "2029-09-21", to: "2029-09-25" },
    { city: 1, from: "2029-09-22", to: "2029-09-23" },
    { city: 2, from: "2029-09-21", to: "2029-09-23" },
  ];
  for (const question of asked) {
    const { city, from, to, rooms } = question;
    const path = `/cities/${city}/summary?from=${from}&to=${to}${rooms ? `&rooms=${rooms}` : ""}`;
    const first = await request("GET", path);
    if (first.status !== 200) return [`${path} отвечает ${first.status}. Причина — в журнале: docker compose logs server`];
    const expected = await countFree(question);
    if (["found", "min_price", "with_pets"].some((name) => first.body?.[name] !== expected[name])) {
      return [`${path} отвечает: нашлось ${first.body?.found}. На самом деле — ${expected.found}. Похоже, гость получил чужую сводку.`];
    }
    const { response, queries } = await countQueries("GET", path);
    if (queries > 0) return [`Ту же сводку спросили второй раз, а сервер снова пошёл в базу: ${path}`];
    if (JSON.stringify(response.body) !== JSON.stringify(first.body)) return ["Из кэша пришёл не такой же ответ, как из базы."];
  }
  return wrongTtls("summary:*", 60);
}

const CARD = "/apartments/20";

async function probeCard() {
  await dropKeys("card:*");
  const [[price]] = await readDb("SELECT price_per_night FROM apartments WHERE id = 20");
  const newPrice = Number(price) + 500;
  try {
    const first = await request("GET", CARD);
    if (first.status !== 200) return [`${CARD} отвечает ${first.status}. Причина — в журнале: docker compose logs server`];
    if (first.body?.id !== 20) return [`${CARD} отвечает 200, но это не карточка квартиры 20: ${JSON.stringify(first.body).slice(0, 120)}.`];
    if (!Array.isArray(first.body.reviews) || !Array.isArray(first.body.amenities)) return ["Из карточки пропали отзывы или удобства."];
    const { response, queries } = await countQueries("GET", CARD);
    if (queries > 0) return ["Карточку открыли второй раз, а сервер снова пошёл в базу."];
    if (JSON.stringify(response.body) !== JSON.stringify(first.body)) return ["Из кэша пришла не такая же карточка, как из базы."];
    const other = await request("GET", "/apartments/21");
    if (other.body?.id !== 21) return ["Гость открыл квартиру 21, а увидел чужую карточку."];
    if ((await request("GET", "/apartments/0")).status !== 404) return ["На квартиру, которой нет, сервер больше не отвечает 404."];
    const problems = await wrongTtls("card:*", 600);
    if (problems.length) return problems;
    const patched = await request("PATCH", CARD, { price: newPrice });
    if (patched.status !== 200) return [`Хозяин меняет цену, а сервер отвечает ${patched.status}.`];
    const seen = await request("GET", CARD);
    if (seen.body?.price_per_night !== newPrice) return [`Хозяин поставил цену ${newPrice}, а карточка показывает ${seen.body?.price_per_night}.`];
    return await probeOrder(newPrice);
  } finally {
    await setPrice(20, price);
    await dropKeys("card:*");
  }
}

/** Держим строку квартиры, чтобы правка цены застряла на UPDATE, и открываем карточку в эту минуту. */
async function probeOrder(oldPrice) {
  const patch = await withDb(WORK_DB, async (db) => {
    await db.query("BEGIN");
    await db.query("SELECT 1 FROM apartments WHERE id = 20 FOR UPDATE");
    const waiting = request("PATCH", CARD, { price: oldPrice + 500 });
    await sleep(400);
    await request("GET", CARD);
    await db.query("ROLLBACK");
    return waiting;
  });
  if (patch.status !== 200) return [`Правка цены подождала соседа и ответила ${patch.status}.`];
  const seen = await request("GET", CARD);
  return seen.body?.price_per_night === oldPrice + 500 ? []
    : ["Карточку открыли в тот миг, когда цена как раз менялась, и старая цена осталась в кэше. Посмотрите, что происходит раньше: правка в базе или удаление ключа."];
}

/** База один раз обрывает запрос карточки на полпути. Потом она снова работает, и карточка обязана открыться. */
async function probeFailure() {
  await dropKeys("card:*");
  await withDb(WORK_DB, async (db) => {
    await db.query("BEGIN");
    await db.query("LOCK TABLE apartments IN ACCESS EXCLUSIVE MODE");
    let done = false;
    const failing = request("GET", CARD).finally(() => { done = true; });
    while (!done) {
      await db.query(`SELECT pg_cancel_backend(pid) FROM pg_stat_activity
        WHERE usename = current_user AND pg_backend_pid() = ANY (pg_blocking_pids(pid))`);
      await sleep(50);
    }
    await db.query("ROLLBACK");
    await failing;
  });
  let status = 0;
  for (let i = 0; i < 3; i += 1) {
    ({ status } = await request("GET", CARD));
    if (status === 200) return [];
    await sleep(1000);
  }
  return [`База один раз оборвала запрос, и с тех пор ${CARD} отвечает ${status}, хотя база снова работает. Упавший расчёт тоже надо забыть.`];
}

async function probeStampede() {
  const [[price]] = await readDb("SELECT price_per_night FROM apartments WHERE id = 20");
  const crowd = (paths) => Promise.all(paths.map((path) => request("GET", path, null, 20_000)));
  try {
    await dropKeys("card:*");
    const { response: answers, queries } = await countQueriesOf(() => crowd(Array(40).fill(CARD)));
    const wrong = answers.find(({ status, body }) => status !== 200 || body?.id !== 20);
    if (wrong) return [`Из сорока посетителей кто-то получил ответ ${wrong.status} вместо карточки.`];
    if (queries > 3) return [`Сорок посетителей разом стоили базе запросов: ${queries}. Одной карточке хватает трёх.`];
    if ((await countQueries("GET", CARD)).queries > 0) return ["Толпа ушла, а карточка в кэш так и не попала."];
    const problems = await wrongTtls("card:*", 600);
    if (problems.length) return problems;
    await dropKeys("card:*");
    const pair = await crowd([CARD, "/apartments/21", CARD, "/apartments/21"]);
    if (pair.some(({ body }, i) => body?.id !== [20, 21, 20, 21][i])) return ["Квартиры 20 и 21 открыли одновременно, и кто-то увидел чужую карточку."];
    // Цена меняется в обход сервера, ключ удаляем сами: остаться могло только то, что запомнил сам сервер.
    await dropKeys("card:*");
    await setPrice(20, Number(price) + 700);
    const seen = await request("GET", CARD);
    if (seen.body?.price_per_night !== Number(price) + 700) return ["Ключ удалили, а сервер всё ещё отдаёт прошлую карточку: он не забыл законченный расчёт."];
    const missing = [await request("GET", "/apartments/0"), await request("GET", "/apartments/0")];
    if (missing.some(({ status }) => status !== 404)) return ["На квартиру, которой нет, сервер больше не отвечает 404."];
    return await probeFailure();
  } finally {
    await setPrice(20, price);
    await dropKeys("card:*");
  }
}

async function probeLogin() {
  await dropKeys("attempts:*");
  const login = async (email, code) => (await request("POST", "/login", { email, code })).status;
  try {
    const first = await login("oleg@example.com", "0000");
    if (first !== 401) return [`На первый неверный код сервер отвечает ${first}, а не 401.`];
    const ttls = await wrongTtls("attempts:*", 900);
    if (ttls.length) return ttls;
    // Укорачиваем срок сами: следующая попытка не должна его продлить.
    await withRedis(async (client) => {
      for (const key of await client.keys("attempts:*")) await client.expire(key, 300);
    });
    const next = [];
    for (let i = 0; i < 4; i += 1) next.push(await login("oleg@example.com", "0000"));
    if (next.some((status) => status !== 401)) return [`Пять попыток ещё можно, а сервер на них ответил: 401, ${next.join(", ")}.`];
    if (Object.values(await readTtls("attempts:*")).some((ttl) => ttl > 300)) return ["Каждая новая попытка продлевает срок. Гость, который ошибается раз в десять минут, не войдёт никогда."];
    const sixth = await login("oleg@example.com", "4821");
    if (sixth !== 429) return [`Шестая попытка получила ${sixth}, а не 429. Даже верный код после пяти ошибок не принимаем.`];
    if ((await login("Oleg@Example.com", "0000")) !== 429) return ["Oleg@Example.com — тот же человек, а счётчик у него оказался другой."];
    if ((await login("anna@example.com", "4821")) !== 200) return ["Олег исчерпал попытки, а не пускают уже и Анну."];

    for (let i = 0; i < 4; i += 1) await login("nina@example.com", "0000");
    if ((await login("nina@example.com", "4821")) !== 200) return ["Пятая попытка с верным кодом должна пройти."];
    if ((await login("nina@example.com", "0000")) !== 401) return ["После удачного входа счёт должен начаться заново."];

    const crowd = countBy(await Promise.all(Array.from({ length: 20 }, () => login("denis@example.com", "0000"))));
    return crowd[401] === 5 && crowd[429] === 15 ? [] : [`Двадцать попыток разом: проверку кода прошли ${crowd[401] ?? 0}, а должны пять.`];
  } finally {
    await dropKeys("attempts:*");
  }
}

export default {
  title: "Кэш в Redis",
  tasks: [
    {
      kind: "redis",
      text: `
        «Популярное сегодня»: упорядоченное множество popular:2029-09-11, где участник — номер
        квартиры, а число — сколько раз её открыли. За последнюю минуту квартиру 9 открыли пять раз,
        20 — один раз, 7 — тоже один, впервые за день. Прибавьте это к тому, что уже есть.
        Дайте ключу срок двое суток.
        Последней командой покажите три самые популярные квартиры с числами, начиная с первой.`,
      given: "ZADD popular:2029-09-11 41 9 44 20 17 14 30 4",
      variants: [
        { what: "за это время квартиру 9 открыли ещё десять раз", given: ["ZINCRBY popular:2029-09-11 10 9"] },
        { what: "квартиру 14 смотрят чаще всех", given: ["ZINCRBY popular:2029-09-11 90 14"] },
      ],
      right: [
        "ZADD popular:2029-09-11 INCR 5 9\nZADD popular:2029-09-11 INCR 1 20\nZADD popular:2029-09-11 INCR 1 7\nEXPIRE popular:2029-09-11 172800\nZREVRANGE popular:2029-09-11 0 2 WITHSCORES",
      ],
      wrong: [
        "ZADD popular:2029-09-11 46 9 45 20 1 7\nEXPIRE popular:2029-09-11 172800\nZRANGE popular:2029-09-11 0 2 REV WITHSCORES",
        "ZINCRBY popular:2029-09-11 5 9\nZINCRBY popular:2029-09-11 1 20\nZINCRBY popular:2029-09-11 1 7\nZRANGE popular:2029-09-11 0 2 REV WITHSCORES",
        "ZINCRBY popular:2029-09-11 5 9\nZINCRBY popular:2029-09-11 1 20\nZINCRBY popular:2029-09-11 1 7\nEXPIRE popular:2029-09-11 172800\nZRANGE popular:2029-09-11 0 2 WITHSCORES",
      ],
    },
    {
      kind: "state",
      text: `
        Сайт показывает двадцать самых дешёвых свободных квартир города: /cities/1/cheap.
        Постройте индекс, с которым базе не надо перебирать все квартиры города.`,
      plans: [
        { what: "самые дешёвые в Казани", sql: CHEAP(1), pages: 600 },
        { what: "самые дешёвые в Калининграде", sql: CHEAP(3), pages: 600 },
      ],
      spoiled: [
        {
          sql: "DROP INDEX apartments_city_id_price_per_night_id_idx; CREATE INDEX only_price ON apartments (price_per_night)",
          undo: "DROP INDEX only_price; CREATE INDEX ON apartments (city_id, price_per_night, id) WHERE published_on IS NOT NULL",
        },
      ],
    },
    {
      kind: "server",
      file: "cities.ts",
      probe: probeSummary,
      wrong: [
        `@Get(':id/summary')
async summary(@Param('id', ParseIntPipe) id: number, @Query('from') from: string, @Query('to') to: string, @Query('rooms') rooms?: string) {
  const key = \`summary:\${id}:\${from}:\${to}\`;
  const saved = await quickly(redis.get(key));
  if (saved) return JSON.parse(saved);
  const answer = await countFree(id, from, to, rooms);
  await quickly(redis.set(key, JSON.stringify(answer), { EX: 60 }));
  return answer;
}`,
        swap(["[id, from, to, ", "[id, from, "]),
        swap(["{\n      EX: 60,\n    }", "{}"]),
      ],
      right: [
        swap(["'summary:' +\n    [id, from, to, rooms ?? 'any'].join(':')", "`summary:${JSON.stringify([id, from, to, rooms])}`"]),
      ],
    },
    {
      kind: "server",
      file: "apartments.ts",
      probe: probeCard,
      wrong: [
        `@Patch(':id')
async changePrice(@Param('id', ParseIntPipe) id: number, @Body('price', ParseIntPipe) price: number) {
  await quickly(redis.del(\`card:\${id}\`));
  const { rows } = await pool.query('UPDATE apartments SET price_per_night = $2 WHERE id = $1 RETURNING id, price_per_night', [id, price]);
  if (rows.length === 0) throw new NotFoundException('Квартиры нет');
  return rows[0];
}`,
        swap(["  await quickly(redis.del(`card:${id}`));\n", ""]),
      ],
      right: [
        swap(["  const { rows } = await pool.query(\n    `UPDATE", "  await quickly(redis.del(`card:${id}`));\n  const { rows } = await pool.query(\n    `UPDATE"]),
      ],
    },
    {
      kind: "server",
      file: "apartments.ts",
      needs: 4,
      probe: probeStampede,
      wrong: [
        `function loadOnce(id: number) {
  const work = loading.get(id) ?? loadAndSave(id);
  loading.set(id, work);
  return work;
}`,
        // После ошибки обещание остаётся в Map навсегда.
        swap([".finally(() => {\n    loading.delete(id);\n  })", ".then((card) => {\n    loading.delete(id);\n    return card;\n  })"]),
      ],
      right: [
        // Очередь к базе держит не память сервера, а замок в Redis.
        `@Get(':id')
async card(@Param('id', ParseIntPipe) id: number) {
  const key = \`card:\${id}\`;
  for (let i = 0; i < 100; i += 1) {
    const saved = await quickly(redis.get(key));
    if (saved) return JSON.parse(saved);
    if (await quickly(redis.set(\`lock:\${id}\`, '1', { NX: true, PX: 5000 }))) break;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  try {
    const card = await loadCard(id);
    await quickly(redis.set(key, JSON.stringify(card), { EX: 600 }));
    return card;
  } finally {
    await quickly(redis.del(\`lock:\${id}\`));
  }
}`,
      ],
    },
    {
      kind: "server",
      file: "login.ts",
      probe: probeLogin,
      wrong: [
        `@Post()
@HttpCode(200)
async login(@Body('email') email: string, @Body('code') code: string) {
  const key = \`attempts:\${email.toLowerCase()}\`;
  const attempts = await quickly(redis.incr(key)) ?? 0;
  await quickly(redis.expire(key, 900));
  if (attempts > 5) throw new HttpException('Слишком много попыток', HttpStatus.TOO_MANY_REQUESTS);
  if (code !== CODE) throw new UnauthorizedException('Код не подошёл');
  await quickly(redis.del(key));
  return { email };
}`,
        `@Post()
@HttpCode(200)
async login(@Body('email') email: string, @Body('code') code: string) {
  const key = \`attempts:\${email.toLowerCase()}\`;
  const attempts = Number(await quickly(redis.get(key)) ?? 0);
  if (attempts >= 5) throw new HttpException('Слишком много попыток', HttpStatus.TOO_MANY_REQUESTS);
  if (attempts === 0) await quickly(redis.set(key, 1, { EX: 900 }));
  else await quickly(redis.set(key, attempts + 1, { KEEPTTL: true } as never));
  if (code !== CODE) throw new UnauthorizedException('Код не подошёл');
  await quickly(redis.del(key));
  return { email };
}`,
      ],
      right: [
        swap([".set(key, 0, { EX: 900, NX: true })\n      .incr(key)", ".incr(key)\n      .expire(key, 900, 'NX')"], ["replies?.[1]", "replies?.[0]"]),
      ],
    },
  ],
};
