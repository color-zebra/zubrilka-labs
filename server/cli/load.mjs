// Команда load: обычные посетители и ещё кто-нибудь, из-за кого пришла жалоба. Раз в секунду — строка с тем, что видят люди и приборы.
import { freshServer } from "./check.mjs";
import { serverQueries } from "./db.mjs";
import { download, get, keeper, neighbors, post, setNeighbor } from "./http.mjs";
import { rollout } from "./rollout.mjs";
import { askQuote, newBooking, openAndLeave, search } from "./rounds.mjs";
import { sleep, Stop } from "./world.mjs";

const day = (n) => new Date(Date.UTC(2031, 9, 1) + n * 86_400_000).toISOString().slice(0, 10);
/** Каждый запуск берёт свои даты: вчерашние брони и расчёты сегодняшним не мешают. */
const shift = Date.now() % 100_000;

/** Календарь занятых дат из другого сервиса: по шесть тысяч строк на пятьдесят квартир. */
const calendar = () => Array.from({ length: 6000 }, (_, n) => ({ flatId: 1 + (n % 50), from: day(n), to: day(n + 2) }));

const SCENARIOS = {
  обычная: { about: "люди ищут жильё и открывают страницы, 50 запросов в секунду", seconds: 10 },
  день: {
    about: "то же и дела обычного дня: брони, календари хозяев, выгрузка для бухгалтера", seconds: 12,
    events: [
      [2, "Гость бронирует квартиру и ошибся в почте", () => post("/bookings", { flatId: 20, guestName: "Гость", guestEmail: "annasergeevnakotovaizsamary", checkIn: "2031-09-01", checkOut: "2031-09-03" }, { timeout: 60_000 })],
      [5, "Хозяин загружает календарь занятых дат", () => post("/hosts/2/calendar", { rows: calendar() }, { timeout: 60_000 })],
      [8, "Бухгалтер скачивает выгрузку", () => get("/exports/bookings.json.gz", { timeout: 60_000, raw: true })],
    ],
  },
  хозяева: {
    about: "то же, и хозяева добавляют квартиры: набирают адрес, потом сохраняют", seconds: 12,
    everySecond: (second, note) => {
      for (let n = 0; n < 2; n += 1) note("подсказка адреса", get("/addresses?q=Роз", { timeout: 20_000 }));
      for (let n = 0; n < 2; n += 1) note("новая квартира", post("/flats", { hostId: 2, title: "Студия", address: `Роз, ${second * 2 + n}`, price: 4000 }, { timeout: 20_000 }));
    },
  },
  робот: {
    about: "робот соседнего сайта: 1000 раз открыл страницу и ушёл, поискал, спросил цену. Можно назвать другое число: load робот 200",
    run: robot,
  },
  выписка: { about: "один человек скачивает выписку. Чтобы скачали сразу пятеро: load выписка 5", run: statement },
  выплаты: { about: "десять человек начинают качать выплаты и закрывают вкладку на середине", run: payouts },
  бронь: { about: "один гость бронирует квартиру, другой сразу после него открывает страницу", run: oneBooking },
  выкатка: { about: "люди бронируют, а сервер в это время останавливают", run: rolloutShow },
  обед: {
    about: "первая жалоба смены: будний день до обеда, ускоренный", seconds: 15, fresh: true,
    everySecond: (second, note) => note("остальные посетители", post(`/bookings/${second % 2 ? 199_100 + second * 11 - ((199_100 + second * 11) % 11) : 900_000 + second}/move`, { checkIn: "2031-11-01", checkOut: "2031-11-03" }, { timeout: 20_000 })),
  },
  утро: {
    about: "вторая жалоба смены: десять утра, хозяева открывают сводку", seconds: 10, fresh: true,
    everySecond: (second, note) => second % 3 === 0 && note("остальные посетители", get(`/hosts/${second}/summary`, { timeout: 60_000 })),
  },
  почта: { about: "третья жалоба смены: почта молчит, а люди бронируют, 1000 броней", run: silentMail },
};

/**
 * Показатели сервера. Сначала — любой другой ответ: если поток был занят, вопрос к /health дождался бы конца вместе со всеми и сбросил
 * loopMs раньше, чем счётчик успел записать задержку.
 */
async function readHealth() {
  await get("/", { timeout: 60_000 });
  const health = await get("/health", { timeout: 20_000 });
  // Прибор только что сбросили, и первый отсчёт он пропускает. Займёт поток кто-то сразу — задержка потеряется.
  await sleep(50);
  return health;
}

const pad = (values, widths) => values.map((value, i) => String(value ?? "—").padStart(widths[i])).join(" | ");
const HEAD = ["секунда", "ответов", "самый долгий, мс", "ошибок", "loopMs", "heapMb", "dbWaiting"];
const WIDTHS = HEAD.map((name) => name.length);

/** Обычные посетители: 50 запросов в секунду, сколько бы ни отвечал сервер. */
function visitors() {
  let going = true;
  let done = [];
  const pages = [(n) => `/flats/${1 + ((n * 7) % 400)}`, (n) => `/bookings/${1 + ((n * 991) % 200_000)}`, (n) => `/flats/${1 + ((n * 13) % 400)}`, (n) => `/flats?city=${["Сочи", "Казань", "Тверь", "Псков"][n % 4]}`];
  const work = (async () => {
    const visits = [];
    for (let n = 0; going; n += 1) {
      visits.push(get(pages[n % 4](n), { timeout: 20_000 }).then((answer) => done.push(answer)));
      await sleep(20);
    }
    await Promise.all(visits);
  })();
  return {
    /** Кто успел получить ответ с прошлого вопроса. */
    take() {
      const taken = done;
      done = [];
      return taken;
    },
    stop() {
      going = false;
      return work;
    },
  };
}

function printRow(second, answers, health) {
  const slowest = answers.length ? Math.max(...answers.map(({ ms }) => ms)) : null;
  const { loopMs, heapMb, dbWaiting } = health.status === 200 ? health.body : {};
  console.log(pad([second, answers.length, slowest, answers.filter(({ status }) => status !== 200).length, loopMs, heapMb, dbWaiting], WIDTHS));
}

export async function runVisitors({ seconds, events = [], everySecond }, print = true) {
  if (print) console.log(HEAD.join(" | "));
  await readHealth();
  const people = visitors();
  const others = [];
  const note = (what, answer) => others.push(answer.then((result) => ({ what, ...result })));
  let next = Date.now();
  for (let second = 1; second <= seconds; second += 1) {
    for (const [when, what, act] of events) {
      if (when !== second) continue;
      if (print) console.log(`  ${what}`);
      note(what, act());
    }
    everySecond?.(second, note);
    next += 1000;
    await sleep(Math.max(0, next - Date.now()));
    const health = await readHealth();
    if (print) printRow(second, people.take(), health);
  }
  await people.stop();
  const late = people.take();
  if (print && late.length > 5) console.log(`Нагрузка кончилась. Ответов, которые пришли уже после неё: ${late.length}, самый долгий — ${Math.max(...late.map(({ ms }) => ms))} мс.`);
  return Promise.all(others);
}

function printOthers(results) {
  for (const what of new Set(results.map((result) => result.what))) {
    const all = results.filter((result) => result.what === what);
    const codes = Map.groupBy(all, ({ status }) => status || "нет ответа");
    const text = [...codes].map(([status, some]) => `${status} — ${some.length}`).join(", ");
    console.log(`${what}: ${text}; самый долгий ответ — ${Math.max(...all.map(({ ms }) => ms))} мс`);
  }
}

async function robot(count = 1000) {
  const heap = async () => {
    const { status, body } = await get("/health", { timeout: 20_000 });
    if (status !== 200) throw new Stop("Сервер не отвечает. Почему — в журнале: docker compose logs server");
    return body.heapMb ?? "—";
  };
  console.log(`Робот пришёл. heapMb до него: ${await heap()}`);
  for (let i = 0; i < count; i += 25) {
    await Promise.all(Array.from({ length: Math.min(25, count - i) }, async (_, k) => {
      const n = shift * 1000 + i + k;
      await openAndLeave(n).catch(() => {});
      await search();
      await askQuote(n % 1_000_000);
    }));
    if ((i + 25) % 500 === 0) console.log(`${i + 25} кругов, heapMb ${await heap()}`);
  }
  console.log(`Робот ушёл. Он ${count} раз открыл страницу с живой ценой, искал и спрашивал цену на новые даты.`);
}

async function statement(count = 1) {
  const { rss } = await keeper("GET /memory");
  console.log(`Память процесса до загрузки — ${rss} МБ. Выписку качают: ${count}.`);
  const from = (await keeper("GET /state")).journal;
  const answers = await Promise.all(Array.from({ length: count }, () => get("/exports/statement.csv", { timeout: 60_000, raw: true })));
  for (const { status, body, error, ms } of answers) console.log(status === 200 ? `  скачал ${(body.length / 1e6).toFixed(1)} МБ за ${(ms / 1000).toFixed(1)} с` : `  не скачал: ${status || error}`);
  await sleep(300);
  const fell = (await keeper(`GET /journal?from=${from}`)).find((line) => line.startsWith("СЕРВЕР УПАЛ"));
  console.log(fell ? `${fell}\nЧто сервер успел сказать: docker compose logs server --tail 30` : `Самая большая память процесса с запуска — ${(await keeper("GET /memory")).peak} МБ.`);
}

async function payouts() {
  const people = await Promise.all(Array.from({ length: 10 }, () => download("/exports/payouts.csv").catch(() => null)));
  await sleep(300);
  for (const person of people) person?.leave();
  console.log("Десять человек начали качать выплаты и закрыли вкладку. Две секунды тишины.");
  await sleep(2000);
  const { status, error, ms } = await get("/flats/20", { timeout: 5000 });
  console.log(`Новый посетитель открывает страницу квартиры: ${status || error} через ${ms} мс.`);
  console.log(`Соединений с базой занято: ${(await serverQueries()).filter(({ state }) => state !== "idle").length}.`);
}

async function oneBooking() {
  const answer = await post("/bookings", newBooking(shift * 10), { timeout: 20_000 });
  console.log(`Гость забронировал квартиру: ${answer.status ? `${answer.status} ${JSON.stringify(answer.body)}` : answer.error} через ${answer.ms} мс.`);
  await sleep(300);
  const page = await get("/flats/20", { timeout: 5000 });
  console.log(`Другой гость открывает страницу квартиры: ${page.status || page.error} через ${page.ms} мс.`);
}

async function rolloutShow() {
  console.log("Люди бронируют и смотрят квартиры, балансировщик раз в полсекунды спрашивает /ready. Через секунду серверу пошлют SIGTERM.");
  const { stop, errors, first, accepted, confirmed, waiting, guestLeft } = await rollout();
  if (stop) console.log(`Сервер ушёл через ${(stop.ms / 1000).toFixed(1)} с, код выхода ${stop.code}${stop.killed ? ": сам не успел, его убили" : ""}.`);
  console.log(`Ошибок у людей: ${errors}${first ? `, первая — ${first}` : ""}.`);
  console.log(`Ответов «бронь подтверждена»: ${accepted}. Подтверждённых броней в базе: ${confirmed}. Неподтверждённых, которые заняли даты: ${waiting}.`);
  console.log(`Гость с живой ценой ${guestLeft ? "получил честный конец ответа" : "честного конца не дождался"}.`);
  await keeper("POST /restart");
  console.log("Сервер запущен снова.");
}

/** Почта молчит, а люди бронируют. Сервер не перезапускаем и почту не чиним: до и после нагрузки снимают кучу. */
async function silentMail(count = 1000) {
  await setNeighbor("bank", { delay: 0 });
  // Повторная команда режима оборвала бы письма прошлой нагрузки, и память выросла бы не с того уровня.
  if ((await neighbors("state")).mail.mode !== "молчит") await setNeighbor("mail", { mode: "молчит" });
  console.log(`Почта молчит. heapMb до броней: ${(await get("/health")).body?.heapMb}`);
  const first = shift * 10;
  for (let i = 0; i < count; i += 25) {
    await Promise.all(Array.from({ length: 25 }, (_, k) => post("/bookings", newBooking(first + i + k), { timeout: 20_000 })));
    if ((i + 25) % 250 === 0) console.log(`${i + 25} броней, heapMb ${(await get("/health")).body?.heapMb ?? "сервер не ответил"}`);
  }
  await sleep(6000);
  console.log(`Прошло ещё шесть секунд, heapMb ${(await get("/health")).body?.heapMb ?? "сервер не ответил"}`);
  await setNeighbor("bank", { delay: 1500 });
  console.log("Почта всё ещё молчит. Включить её: docker compose run --rm lab mail отвечает");
}

export function scenario(name) {
  const found = SCENARIOS[name?.normalize("NFC")];
  if (found) return found;
  const list = Object.entries(SCENARIOS).map(([key, { about }]) => `  load ${key.padEnd(9)} ${about}`).join("\n");
  throw new Stop(`${name ? `Нагрузки «${name}» нет. ` : ""}Какую нагрузку дать?\n${list}`);
}

export async function load(name, count) {
  const chosen = scenario(name);
  if (!(await get("/health", { timeout: 20_000 })).status) throw new Stop("Сервер не отвечает. Поднимите его: docker compose up -d. Журнал: docker compose logs server");
  // Эти нагрузки не должны мешать друг другу: каждую смотрим на только что запущенном сервере.
  if (chosen.fresh) {
    const trouble = await freshServer();
    if (trouble) throw new Stop(trouble);
    console.log("Сервер запущен заново.");
  }
  if (chosen.run) {
    const number = count === undefined ? undefined : Number(count);
    if (number !== undefined && !(Number.isInteger(number) && number > 0)) throw new Stop(`Число должно быть целым, например: load ${name} 200`);
    await chosen.run(number);
    return true;
  }
  printOthers(await runVisitors(chosen));
  return true;
}
