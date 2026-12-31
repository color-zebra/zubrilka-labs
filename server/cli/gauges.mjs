// Приборы третьего практикума: таблица заданий, книга банка и исполнители.
import { query } from "./db.mjs";
import { get, keeper, neighbors, post } from "./http.mjs";
import { until } from "./measure.mjs";
import { NO_SERVER, Stop } from "./world.mjs";

const rub = (value) => String(value).replace(/\B(?=(\d{3})+$)/g, " ");
const ago = (ms) => (ms < 90_000 ? `${Math.max(0, Math.round(ms / 1000))} с` : ms < 5_400_000 ? `${Math.round(ms / 60_000)} мин` : `${Math.round(ms / 3_600_000)} ч`);

/** Таблица ровными столбцами: первая строка — заголовок. */
export function table(rows) {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((row) => String(row[i]).length)));
  for (const row of rows) console.log(`  ${row.map((cell, i) => String(cell).padEnd(widths[i])).join("  ").trimEnd()}`);
}

const times = (n) => `${n} ${n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? "раза" : "раз"}`;
const seconds = (ms) => (ms / 1000).toFixed(1).replace(".", ",");
const PAGE = { held: "залог у нас", returning: "возвращаем", returned: "вернули", kept: "удержали весь" };

/** Хозяин нажал «квартиру принял»: сколько он ждал и что после этого видит гость. */
export async function checkOut(id, withhold = "0") {
  if (!/^\d+$/.test(id ?? "") || !/^\d+$/.test(withhold)) throw new Stop("Назовите бронь, от 1 до 400: lab checkout 7. Удержать тысячу за поломку: lab checkout 7 1000");
  const { status, body, ms, error } = await post(`/bookings/${id}/checkout`, { withhold: Number(withhold) }, { timeout: 30_000 });
  if (status === 0) throw new Stop(`Сервер не ответил: ${error}. Журнал: docker compose logs server`);
  console.log(`Хозяин ждал ${seconds(ms)} с. Ответ сервера: ${status} ${JSON.stringify(body)}`);
  const page = (await get(`/bookings/${id}/deposit`)).body;
  if (PAGE[page?.status]) console.log(`Гость видит: ${PAGE[page.status]}, ${rub(page.amount)} ₽.`);
}

/** Хозяин передумал удерживать. */
export async function release(id) {
  if (!/^\d+$/.test(id ?? "")) throw new Stop("Назовите бронь: lab release 9");
  const { status, body, error } = await post(`/bookings/${id}/release`, {});
  if (status === 404) throw new Stop("Возвращать удержанное сервер научится в уроке 3-3.");
  console.log(status ? `Ответ сервера: ${status} ${JSON.stringify(body)}` : `Сервер не ответил: ${error}.`);
}

/** Дежурный запускает задание с разбора заново. */
export async function retry(id) {
  if (!/^\d+$/.test(id ?? "")) throw new Stop("Назовите номер задания из таблицы lab jobs: lab retry 3");
  const { status, body, error } = await post(`/jobs/${id}/retry`, {});
  if (status === 404) throw new Stop("Запускать задания заново сервер научится в уроке 3-4.");
  console.log(status ? `Ответ сервера: ${status} ${JSON.stringify(body)}` : `Сервер не ответил: ${error}.`);
}

const EVENTS = { обычно: "рассказывает о каждом возврате по разу", дважды: "присылает события дважды и не по порядку", нет: "ничего не рассказывает" };

const STATES = { waiting: "ждёт", done: "сделано", review: "на разборе", dropped: "решили не делать", moved: "в очереди" };
const SHOWN = 15;
const deed = ({ kind, payload }) => {
  const text = `${kind} ${Object.values(payload).join(" ")}`;
  return text.length > 28 ? `${text.slice(0, 27)}…` : text;
};

export async function showJobs() {
  const rows = await query(
    `SELECT id, kind, payload, state, tries, take_no, last_error,
            extract(epoch FROM clock_timestamp() - created_at) * 1000 AS age,
            extract(epoch FROM taken_until - clock_timestamp()) * 1000 AS taken,
            extract(epoch FROM not_before - clock_timestamp()) * 1000 AS pause
     FROM jobs ORDER BY state = 'done', id`,
  );
  if (rows.length === 0) return console.log("Заданий нет.");
  const count = (state) => rows.filter((row) => row.state === state).length;
  console.log(["waiting", "review", "dropped", "moved", "done"].filter(count).map((state) => `${STATES[state]}: ${count(state)}`).join(", "));
  const what = ({ state, taken, pause }) => {
    if (state !== "waiting") return STATES[state];
    if (taken > 0) return `взято ещё на ${ago(taken)}`;
    if (taken !== null) return "взято, срок вышел";
    return pause > 500 ? `ждёт паузу, ${ago(pause)}` : "ждёт";
  };
  table([
    ["№", "дело", "что с ним", "не вышло", "взятий", "лежит", "ошибка"],
    ...rows.slice(0, SHOWN).map((row) => [row.id, deed(row), what(row), row.tries, row.take_no, ago(row.age), (row.last_error ?? "").slice(0, 60)]),
  ]);
  if (rows.length > SHOWN) console.log(`  …и ещё ${rows.length - SHOWN}`);
}

/** Письма, которые почта приняла: кому и сколько раз одно и то же. */
export async function showMail() {
  const letters = await neighbors("letters");
  if (letters.length === 0) return console.log("Писем не было.");
  const same = new Map();
  for (const { to, text } of letters) same.set(`${to}\n${text}`, (same.get(`${to}\n${text}`) ?? 0) + 1);
  console.log(`Писем: ${letters.length}`);
  table([["кому", "раз", "письмо"], ...[...same].slice(-SHOWN).map(([key, count]) => [key.split("\n")[0], count, key.split("\n")[1]])]);
  if (same.size > SHOWN) console.log(`  …и ещё ${same.size - SHOWN}`);
  // Письма с разметкой есть только в уроках 4-*.
  const drawn = letters.findLast(({ html }) => html);
  if (drawn) console.log(`Последнее письмо с разметкой, на ${drawn.to}:\n  ${drawn.html.replaceAll("\n", "\n  ")}`);
}

const MODES = {
  отвечает: "отвечает как обычно",
  медлит: "отвечает через четыре секунды",
  молчит: "берёт трубку и молчит, денег не отдаёт",
  отказывает: "отвечает ошибкой 500",
  поздно: "деньги отдаёт сразу, а ответить не успевает",
};

export async function bank(mode, how) {
  if (mode === "события") {
    if (!EVENTS[how]) throw new Stop(`Как банку рассказывать о возвратах? Варианты: ${Object.keys(EVENTS).map((word) => `lab bank события ${word}`).join(", ")}.`);
    await neighbors("ledger", { events: how });
    return console.log(`Банк теперь ${EVENTS[how]}.`);
  }
  if (mode === "закрыть") {
    const [row] = await query("SELECT payment FROM bookings WHERE id = $1", [/^\d+$/.test(how ?? "") ? how : 0]);
    if (!row) throw new Stop("Чью карту закрыть? Назовите бронь: lab bank закрыть 7");
    await neighbors("ledger", { closed: [row.payment] });
    return console.log(`Карта гостя с бронью ${how} закрыта: деньги на неё банк не вернёт.`);
  }
  if (mode) {
    if (!MODES[mode]) throw new Stop(`Как работать банку? Например: lab bank молчит. Варианты: ${Object.keys(MODES).join(", ")}.`);
    await neighbors("ledger", mode === "медлит" ? { mode: "отвечает", delay: 4000 } : { mode, delay: 100 });
    return console.log(`Банк теперь ${MODES[mode]}.`);
  }
  const { mode: now, delay, calls, entries, charges, sent, refused } = await neighbors("ledger");
  const gave = charges.length && !entries.length ? "" : `, отдал деньги ${times(entries.length)}, всего ${rub(entries.reduce((sum, { amount }) => sum + amount, 0))} ₽`;
  console.log(`Банк ${MODES[delay > 1000 ? "медлит" : now]}. Звонков: ${calls.length}${gave}.`);
  if (charges.length) console.log(`Списал с гостей: ${times(charges.length)}, всего ${rub(charges.reduce((sum, { amount }) => sum + amount, 0))} ₽. Вернул из них ${rub(charges.reduce((sum, { returned }) => sum + returned, 0))} ₽.`);
  if (calls.length === 0) return;
  const done = (call) => (call.ended ? (typeof call.status === "number" ? `ответил ${call.status}` : "не дождались ответа") : "ещё на линии");
  const during = (call) => ({ at, payment }) => payment === call.payment && at >= call.at && (!call.ended || at <= call.ended);
  const money = (call) => {
    if (call.what === "returns") return call.status === 200 ? "вернул" : "—";
    if (call.what === "charges") return charges.some(during(call)) ? "списал" : "—";
    return entries.some(during(call)) ? "ушли" : "—";
  };
  if (calls.length > SHOWN) console.log(`  Последние ${SHOWN}:`);
  table([
    ["звонок", "платёж", "рублей", "ключ", "чем кончился", "деньги"],
    ...calls.slice(-SHOWN).map((call) => [call.n, call.payment ?? "—", call.amount === null ? "—" : rub(call.amount), call.key ?? "нет", done(call), money(call)]),
  ]);
  // Сверка: книга банка и то, что «Ключ» записал у себя со слов банка.
  if (sent === 0) return;
  const [{ sum }] = await query("SELECT -coalesce(sum(amount), 0)::integer AS sum FROM money");
  console.log(`Событий прислал: ${sent}${refused ? `, не приняли ${times(refused)}` : ""}. «Ключ» по ним записал, что гости получили ${rub(sum)} ₽.`);
}

const LOCKS = { отвечает: "отвечает как обычно", молчит: "берёт трубку и молчит, кодов не выдаёт", отказывает: "отвечает ошибкой 500", поздно: "код выдаёт сразу, а ответить не успевает", пусто: "говорит, что свободных кодов нет" };

export async function locks(mode) {
  if (mode) {
    if (!LOCKS[mode]) throw new Stop(`Как работать сервису замков? Например: lab locks молчит. Варианты: ${Object.keys(LOCKS).join(", ")}.`);
    await neighbors("locks", { mode });
    return console.log(`Сервис замков теперь ${LOCKS[mode]}.`);
  }
  const { mode: now, calls, codes } = await neighbors("locks");
  console.log(`Сервис замков ${LOCKS[now]}. Звонков: ${calls.length}.`);
  if (codes.length) table([["операция", "код", "дверь"], ...codes.slice(-SHOWN).map(({ ref, code, live }) => [ref, code, live ? "открывает" : "погашен"])]);
}

/** Поздний гость бронирует дом на сегодня: что он видит, пока идёт операция. */
export async function stay(flat) {
  if (!/^\d+$/.test(flat ?? "") || flat < 1 || flat > 400) throw new Stop("Назовите квартиру, от 1 до 400: lab stay 7");
  const { status, body, error } = await post("/stays", {
    flatId: Number(flat), guestName: "Полина", guestEmail: `late${flat}@example.com`, card: `card-${flat}`, checkIn: "2032-02-13", checkOut: "2032-02-14", price: 9000,
  });
  if (status !== 202) throw new Stop(status ? `Ответ сервера: ${status} ${JSON.stringify(body)}` : `Сервер не ответил: ${error}.`);
  const began = Date.now();
  let seen = "";
  while (Date.now() - began < 10_000) {
    const page = (await get(`/stays/${body.id}`)).body;
    if (page?.text && page.text !== seen) console.log(`${seconds(Date.now() - began).padStart(4)} с  ${seen = page.text}${page.code ? `: ${page.code}` : ""}`);
    if (page?.state === "done" || page?.state === "cancelled") return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  console.log("Прошло десять секунд, на экране гостя всё то же. Что с операцией: lab stays");
}

export async function stays() {
  const rows = await query("SELECT *, extract(epoch FROM clock_timestamp() - deadline) * 1000 AS over FROM stays ORDER BY id DESC LIMIT 15");
  if (rows.length === 0) return console.log("Операций нет.");
  const { charges } = await neighbors("ledger");
  const { codes } = await neighbors("locks");
  const final = ({ state }) => state === "done" || state === "cancelled";
  table([
    ["№", "квартира", "состояние", "списано", "вернули", "действует кодов", "срок"],
    ...rows.toReversed().map((row) => {
      const mine = charges.filter(({ payment }) => payment === row.card);
      const sum = (field) => rub(mine.reduce((total, one) => total + one[field], 0));
      return [row.id, row.flat_id, row.state, sum("amount"), sum("returned"), codes.filter(({ ref, live }) => live && ref === `stay-${row.id}`).length, final(row) ? "—" : row.over > 0 ? `вышел ${ago(row.over)} назад` : `ещё ${ago(-row.over)}`];
    }),
  ]);
}

const NAMES = { running: "работает", starting: "запускается", frozen: "заморожен", gone: "нет его" };
const DO = { убить: "kill", заморозить: "freeze", разбудить: "wake", остановить: "stop" };

export async function workers(what, number) {
  if (!(await keeper("GET /state"))) throw new Stop(NO_SERVER);
  if (/^\d+$/.test(what ?? "")) {
    if (Number(what) > 4) throw new Stop("Больше четырёх исполнителей контейнеру не потянуть.");
    await keeper(`POST /workers?count=${what}`);
    await until(async () => (await keeper("GET /workers")).every(({ state }) => state !== "starting"), 15_000);
  } else if (what) {
    if (!DO[what]) throw new Stop(`Что сделать с исполнителем? Например: lab workers убить. Варианты: ${Object.keys(DO).join(", ")} или число — сколько держать.`);
    const list = await keeper("GET /workers");
    const n = Number(number ?? list.find(({ state }) => state !== "gone")?.n);
    const result = await keeper(`POST /workers/${DO[what]}?n=${n}`);
    if (!result) throw new Stop("Такого исполнителя нет. Посмотреть, какие есть: lab workers");
    if (what === "остановить") {
      console.log(`Исполнителю ${n} послан SIGTERM. Он ушёл через ${seconds(result.ms)} с, код выхода ${result.code}.`);
      if (result.killed) console.log("Сам он не ушёл: через 10 секунд его убили силой.");
    }
  }
  const list = await keeper("GET /workers");
  console.log(list.length ? list.map(({ n, state }) => `Исполнитель ${n}: ${NAMES[state]}`).join("\n") : "Исполнителей нет.");
  const open = await query("SELECT extract(epoch FROM clock_timestamp() - xact_start) * 1000 AS ms FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'worker' AND xact_start < clock_timestamp() - interval '0.3 seconds' ORDER BY 1 DESC");
  if (open.length) console.log(`Открытых транзакций у исполнителей: ${open.length}. Самая долгая — ${seconds(open[0].ms)} с.`);
  if (list.some(({ state }) => state === "gone")) console.log("Вернуть всех на место: lab workers " + list.length);
}
