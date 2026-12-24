// Нагрузка: lab load <сценарий> [секунды]. Сервер нагружает autocannon, базу без сервера — обычные соединения pg.
import autocannon from "autocannon";
import { connect } from "./db.mjs";
import { queryClickHouse } from "./clickhouse.mjs";
import { withClickHouse } from "./stores.mjs";
import { freeDates, raceForBooking, request, SERVER, serverTrouble, sleep } from "./http.mjs";

const NEIGHBOUR = "/apartments/20/bookings";

/** Гоняет адрес, а рядом раз в 100 мс открывает страницу соседней квартиры: каково остальным гостям. */
async function pressPage(path, seconds) {
  const quiet = await timeOf(NEIGHBOUR);
  const waits = [];
  const run = autocannon({ url: SERVER + path, connections: 20, duration: seconds, timeout: 30 });
  const timer = setInterval(async () => waits.push(await timeOf(NEIGHBOUR)), 100);
  const result = await run;
  clearInterval(timer);
  waits.sort((a, b) => a - b);
  console.log(`Адрес ${path}, 20 посетителей, ${seconds} с`);
  console.log(`  ответов в секунду:       ${Math.round(result.requests.average)}`);
  console.log(`  обычный ответ:           ${result["2xx"] ? `${result.latency.p50} мс` : "ни одного"}`);
  console.log(`  ошибок и обрывов:        ${result.non2xx + result.errors}`);
  console.log(`Сосед ${NEIGHBOUR}`);
  console.log(`  без нагрузки:            ${quiet} мс`);
  console.log(`  под нагрузкой, обычно:   ${waits[Math.floor(waits.length / 2)] ?? "нет ответа"} мс`);
}

async function timeOf(path) {
  const started = performance.now();
  await request("GET", path, null, 30_000);
  return Math.round(performance.now() - started);
}

async function pressCancel() {
  const result = await autocannon({ url: `${SERVER}/bookings/8/cancel`, method: "POST", connections: 1, amount: 12, timeout: 2 });
  console.log(`Двенадцать раз отменили бронь 8, которая уже отменена.`);
  console.log(`  отказов с объяснением:   ${result["4xx"]}`);
  console.log(`  сервер не ответил:       ${result.errors}`);
  const { status } = await request("GET", NEIGHBOUR, null, 3000);
  console.log(`Сосед ${NEIGHBOUR}: ${status === 200 ? "отвечает" : "не отвечает"}`);
  const { body } = await request("GET", "/pool");
  if (body) console.log(`Пул: открыто ${body.total}, свободно ${body.idle}, ждут ${body.waiting}`);
}

async function pressRace() {
  const { dates, answers } = await raceForBooking();
  console.log(`Двадцать гостей разом бронируют квартиру 9, ${dates.checkIn} — ${dates.checkOut}.`);
  console.log(`  подтверждений (201):     ${answers[201] ?? 0}`);
  console.log(`  «даты заняты» (409):     ${answers[409] ?? 0}`);
  const other = Object.entries(answers).filter(([status]) => status !== "201" && status !== "409");
  if (other.length > 0) console.log(`  другое:                  ${other.map(([status, n]) => `${status} — ${n}`).join(", ")}`);
}

/** Обычный день сайта, посекундно: видно, когда гости начали ждать. Двадцать гостей, каждый после ответа отдыхает 100 мс. */
async function pressTraffic(seconds) {
  const { checkIn } = await freeDates(10);
  const day = (n) => new Date(Date.parse(checkIn) + n * 86_400_000).toISOString().slice(0, 10);
  console.log("Двадцать гостей смотрят квартиры и бронируют. Остановить — Ctrl+C.\n");
  console.log("секунда | ответов | самый долгий, мс | ждут | ошибок");
  let answers = [];
  let waiting = 0;
  let booked = 0;
  const until = Date.now() + seconds * 1000;
  async function visit(n) {
    const started = performance.now();
    waiting += 1;
    const { status } =
      n % 3 === 0
        ? await request("POST", "/bookings", { apartmentId: 10, guestId: 1, checkIn: day(booked), checkOut: day(++booked) }, 120_000)
        : await request("GET", n % 3 === 1 ? NEIGHBOUR : "/apartments/21/bookings", null, 120_000);
    waiting -= 1;
    answers.push({ status, time: performance.now() - started });
  }
  const guests = Array.from({ length: 20 }, async (_, guest) => {
    await sleep(guest * 5);
    for (let n = guest; Date.now() < until; n += 1) {
      await visit(n);
      await sleep(100);
    }
  });
  let second = 0;
  const timer = setInterval(() => {
    const errors = answers.filter(({ status }) => status === 0 || status >= 500).length;
    const slowest = answers.length > 0 ? Math.round(Math.max(...answers.map(({ time }) => time))) : "—";
    const cells = [String(++second).padStart(7), String(answers.length).padStart(7), String(slowest).padStart(16), String(waiting).padStart(4), errors];
    console.log(cells.join(" | "));
    answers = [];
  }, 1000);
  await Promise.all(guests);
  clearInterval(timer);
}

/** Урок 2-7: что видит дежурный, пока не знает причин. Только адреса и время, без объяснений. */
async function pressIncident() {
  const show = (what, ms, status) => console.log(`  ${what.padEnd(34)} ${status === 0 ? "нет ответа" : `${ms} мс`}`);
  const visit = async (what, method, path) => {
    const started = performance.now();
    const { status } = await request(method, path, null, 5000);
    show(what, Math.round(performance.now() - started), status);
  };
  console.log("Обходим сайт:");
  await visit("страница квартиры 20", "GET", NEIGHBOUR);
  await visit("брони гостя 297044", "GET", "/bookings?guest=297044");
  await visit("кабинет хозяина 2", "GET", "/owners/2/apartments");
  await visit("отчёт хозяина 2 за август", "GET", "/owners/2/report?month=2029-08");
  // Гость нажал кнопку дважды: два запроса идут одновременно.
  await Promise.all(["отмена брони 8", "она же, второе нажатие"].map((what) => visit(what, "POST", "/bookings/8/cancel")));
}

/** Урок 3-5: тридцать броней подряд, каждую пятую гость тут же отменяет. */
async function pressBookings() {
  let booked = 0;
  let cancelled = 0;
  for (let n = 1; n <= 30; n += 1) {
    const apartmentId = 100 + n;
    const { status, body } = await request("POST", "/bookings", { apartmentId, guestId: n, ...(await freeDates(apartmentId)) }, 10_000);
    if (status !== 201) continue;
    booked += 1;
    if (n % 5 === 0 && (await request("POST", `/bookings/${body.id}/cancel`, null, 10_000)).status === 201) cancelled += 1;
  }
  console.log(`Гости забронировали: ${booked}, отменили: ${cancelled}.`);
}

/** Последние тридцать броней: сколько из них и из отмен знает аналитика. Настоящие брони истории сделаны в 2029 году, новые — сегодня. */
async function compareBookings() {
  const db = await connect();
  const { rows } = await db.query("SELECT id, status FROM bookings WHERE id > (SELECT max(id) FROM bookings WHERE created_at > '2029-01-01') ORDER BY id DESC LIMIT 30");
  await db.end();
  if (rows.length === 0) return console.log("Новых броней ещё нет. Сначала: lab load брони");
  const count = (kind) => `uniqExactIf(booking_id, kind = '${kind}')`;
  let known;
  try {
    known = await withClickHouse((client) => queryClickHouse(client, `SELECT ${count("booking")}, ${count("cancel")} FROM booking_log WHERE booking_id IN (${rows.map(({ id }) => id).join(", ")})`));
  } catch {
    return console.log("ClickHouse не отвечает. Поднимите его: docker compose start clickhouse");
  }
  console.log(`Последние ${rows.length} новых броней:`);
  console.log(`            Postgres | ClickHouse`);
  console.log(`  брони     ${String(rows.length).padStart(8)} | ${known.rows[0][0].padStart(10)}`);
  console.log(`  отмены    ${String(rows.filter(({ status }) => status === "cancelled").length).padStart(8)} | ${known.rows[0][1].padStart(10)}`);
}

const WORK = [
  // Частый и быстрый, средний и средний, редкий и тяжёлый: больше всех времени забирает не самый медленный.
  { every: 1, sql: "SELECT id, title, price_per_night FROM apartments WHERE id = $1", values: (n) => [1 + ((n * 7919) % 30000)] },
  { every: 100, sql: "SELECT id, amount, paid_at FROM payments WHERE booking_id = $1", values: (n) => [1 + ((n * 104729) % 1800000)] },
  {
    every: 1500,
    sql: "SELECT city_id, count(*) FROM bookings JOIN apartments ON apartments.id = bookings.apartment_id GROUP BY city_id",
    values: () => [],
  },
];

async function pressQueries(seconds) {
  console.log(`База ${seconds} с отвечает на обычные запросы сайта…`);
  const until = Date.now() + seconds * 1000;
  const calls = await Promise.all(
    [0, 1, 2, 3].map(async (worker) => {
      const db = await connect();
      let done = 0;
      for (let n = worker * 25; Date.now() < until; n += 1) {
        for (const { every, sql, values } of WORK) {
          if (n % every !== 0) continue;
          await db.query(sql, values(n));
          done += 1;
        }
      }
      await db.end();
      return done;
    }),
  );
  console.log(`Готово: ${calls.reduce((a, b) => a + b)} запросов. Счётчики — в pg_stat_statements.`);
}

const SCENARIOS = {
  кабинет: ["кабинет хозяина 2 открывают двадцать посетителей", (seconds) => pressPage("/owners/2/apartments", seconds)],
  отчёт: ["отчёт хозяина 2 за август", (seconds) => pressPage("/owners/2/report?month=2029-08", seconds)],
  отмена: ["двенадцать раз отменить отменённую бронь", pressCancel],
  гонка: ["двадцать гостей разом бронируют одни даты", pressRace],
  гости: ["обычный день сайта, посекундно (по умолчанию минута)", (seconds) => pressTraffic(seconds), 60],
  обход: ["по разу открыть главные адреса сайта и показать время", pressIncident],
  брони: ["тридцать броней подряд, каждую пятую отменяют", pressBookings],
  сверка: ["последние брони: сколько их в Postgres и сколько в ClickHouse", compareBookings],
  запросы: ["обычные запросы сайта прямо в базу, без сервера", (seconds) => pressQueries(seconds)],
};

export async function load(name, secondsArg) {
  const scenario = SCENARIOS[name?.normalize("NFC")];
  if (!scenario) {
    if (name) console.log(`Сценария «${name}» нет.`);
    console.log(`Сценарии: lab load <название> [секунды]\n`);
    for (const [title, [what]] of Object.entries(SCENARIOS)) console.log(`  ${title.padEnd(9)} ${what}`);
    return !name;
  }
  const [, press, usual = 5] = scenario;
  const seconds = secondsArg === undefined ? usual : Number(secondsArg);
  if (!Number.isInteger(seconds) || seconds < 1) {
    console.log("Длительность — целое число секунд, например: lab load кабинет 10");
    return false;
  }
  const trouble = name === "запросы" ? null : await serverTrouble();
  if (trouble) {
    console.log(trouble);
    return false;
  }
  // В контейнере Node — первый процесс, и без обработчика Ctrl+C он не замечает.
  process.once("SIGINT", () => process.exit(130));
  await press(seconds);
  return true;
}
