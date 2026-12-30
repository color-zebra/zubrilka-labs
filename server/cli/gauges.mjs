// Приборы третьего практикума: таблица заданий, книга банка и исполнители.
import { query } from "./db.mjs";
import { keeper, neighbors } from "./http.mjs";
import { until } from "./measure.mjs";
import { NO_SERVER, Stop } from "./world.mjs";

const rub = (value) => String(value).replace(/\B(?=(\d{3})+$)/g, " ");
const ago = (ms) => (ms < 90_000 ? `${Math.max(0, Math.round(ms / 1000))} с` : ms < 5_400_000 ? `${Math.round(ms / 60_000)} мин` : `${Math.round(ms / 3_600_000)} ч`);

/** Таблица ровными столбцами: первая строка — заголовок. */
function table(rows) {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((row) => String(row[i]).length)));
  for (const row of rows) console.log(`  ${row.map((cell, i) => String(cell).padEnd(widths[i])).join("  ").trimEnd()}`);
}

const STATES = { waiting: "ждёт", done: "сделано", review: "на разборе", dropped: "решили не делать" };
const SHOWN = 15;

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
  console.log(["waiting", "review", "dropped", "done"].filter(count).map((state) => `${STATES[state]}: ${count(state)}`).join(", "));
  const what = ({ state, taken, pause }) => {
    if (state !== "waiting") return STATES[state];
    if (taken > 0) return `взято ещё на ${ago(taken)}`;
    if (taken !== null) return "взято, срок вышел";
    return pause > 500 ? `ждёт паузу, ${ago(pause)}` : "ждёт";
  };
  table([
    ["№", "дело", "что с ним", "не вышло", "взятий", "лежит", "ошибка"],
    ...rows.slice(0, SHOWN).map((row) => [row.id, `${row.kind} ${Object.values(row.payload).join(" ")}`, what(row), row.tries, row.take_no, ago(row.age), (row.last_error ?? "").slice(0, 60)]),
  ]);
  if (rows.length > SHOWN) console.log(`  …и ещё ${rows.length - SHOWN}`);
}

const MODES = {
  отвечает: "отвечает как обычно",
  молчит: "берёт трубку и молчит, денег не отдаёт",
  отказывает: "отвечает ошибкой 500",
  поздно: "деньги отдаёт сразу, а ответить не успевает",
};

export async function bank(mode) {
  if (mode) {
    if (!MODES[mode]) throw new Stop(`Как работать банку? Например: lab bank молчит. Варианты: ${Object.keys(MODES).join(", ")}.`);
    await neighbors("ledger", { mode });
    return console.log(`Банк теперь ${MODES[mode]}.`);
  }
  const { mode: now, calls, entries } = await neighbors("ledger");
  console.log(`Банк ${MODES[now]}. Звонков: ${calls.length}, вернул деньги: ${entries.length} раз, всего ${rub(entries.reduce((sum, { amount }) => sum + amount, 0))} ₽.`);
  if (calls.length === 0) return;
  const done = (call) => (call.ended ? (typeof call.status === "number" ? `ответил ${call.status}` : "не дождались ответа") : "ещё на линии");
  const paid = (call) => entries.some(({ payment, at }) => payment === call.payment && at >= call.at && (!call.ended || at <= call.ended));
  if (calls.length > SHOWN) console.log(`  Последние ${SHOWN}:`);
  table([
    ["звонок", "платёж", "рублей", "ключ", "чем кончился", "деньги"],
    ...calls.slice(-SHOWN).map((call) => [call.n, call.payment ?? "—", call.amount === null ? "—" : rub(call.amount), call.key ?? "нет", done(call), paid(call) ? "ушли" : "—"]),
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
      console.log(`Исполнителю ${n} послан SIGTERM. Он ушёл через ${(result.ms / 1000).toFixed(1)} с, код выхода ${result.code}.`);
      if (result.killed) console.log("Сам он не ушёл: через 10 секунд его убили силой.");
    }
  }
  const list = await keeper("GET /workers");
  console.log(list.length ? list.map(({ n, state }) => `Исполнитель ${n}: ${NAMES[state]}`).join("\n") : "Исполнителей нет.");
  if (list.some(({ state }) => state === "gone")) console.log("Вернуть всех на место: lab workers " + list.length);
}
