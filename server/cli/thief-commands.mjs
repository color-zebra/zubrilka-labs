// Команды ученика в уроках 4-*: побыть вором и посмотреть, что из этого вышло.
import { fingerprint } from "../app/sources.mjs";
import { cleanQueue, freshServer, loadLesson } from "./check.mjs";
import { SRC } from "./code.mjs";
import { openDatabase } from "./db.mjs";
import { table } from "./gauges.mjs";
import { ask, keeper, neighbors } from "./http.mjs";
import { until } from "./measure.mjs";
import { from, idOf, insider, said, sms } from "./thief.mjs";
import { Stop } from "./world.mjs";

/** Каждая атака начинается с нетронутой базы: иначе второй раз вор придёт в мир, который сам же и испортил. */
export async function thief(lesson, number) {
  if (!lesson) throw new Stop("Урок ещё не открыт. Сначала: lab start 4-1");
  const loaded = await loadLesson(lesson);
  const { tasks } = loaded;
  const chosen = number ? [tasks[Number(number) - 1]] : tasks;
  if (!chosen[0]) throw new Stop(`Назовите номер задания: от 1 до ${tasks.length}.`);
  for (const task of chosen) {
    if (!task.thief) continue;
    await cleanQueue(loaded);
    await openDatabase(lesson);
    await neighbors("reset", {});
    const trouble = await freshServer();
    if (trouble) throw new Stop(trouble);
    console.log(`${tasks.indexOf(task) + 1}. ${(await task.thief()).join("\n   ")}`);
  }
}

/** Сохранённый код сервер подхватывает пару секунд. Дождёмся, иначе запрос попадёт ещё в прежний. */
export const freshCode = () =>
  until(async () => {
    const state = await keeper("GET /state");
    return !state || (state.hash === fingerprint(SRC) && !["building", "starting"].includes(state.status));
  }, 15_000);

const HOW = "Например: lab send POST /codes phone=+79000000001";
/** Один запрос к своему серверу. Чужих адресов команда не принимает: атакуем только себя. */
export async function send([method, path, ...pairs]) {
  if (/^https?:|^\/\//i.test(path ?? "")) throw new Stop("Команда ходит только к серверу лаборатории на вашем компьютере. Назовите путь, без адреса сайта. " + HOW);
  // Git Bash на Windows принимает «/codes» за папку и подставляет свою: «C:/Program Files/Git/codes».
  if (/^[a-z]:[\\/]/i.test(path ?? "")) throw new Stop("Git Bash подменил путь: вместо /codes пришло что-то вроде C:/…/codes. Заведите команду lab так, как в уроке 4-1, вместе со словом MSYS_NO_PATHCONV=1.");
  if (!/^(GET|POST|PATCH|PUT|DELETE)$/.test(method ?? "") || !path?.startsWith("/")) throw new Stop(`Назовите метод и путь. ${HOW}`);
  const fields = pairs.map((pair) => {
    const at = pair.indexOf("=");
    if (at < 1) throw new Stop(`Не понял «${pair}»: ждал поле=значение. ${HOW}`);
    return [pair.slice(0, at), pair.slice(at + 1)];
  });
  const { from: address = "198.51.100.9", forged, as, ...fresh } = Object.fromEntries(fields);
  const body = method === "GET" ? undefined : fresh;
  await freshCode();
  const who = as && idOf(as);
  if (as && !who) throw new Stop(`Не знаю гостя «${as}». Есть olga, igor, lidia и от guest3 до guest200.`);
  const reply = who ? await (await insider(who, address)).ask(method, path, body) : await ask(method, path, { headers: from(address, forged), body });
  console.log(typeof reply.body === "object" && reply.body ? `${reply.status} ${JSON.stringify(reply.body, null, 2)}` : `${said(reply)}${reply.body ? ` ${reply.body}` : ""}`);
}

export async function showBill() {
  const { count, rubles, messages } = await sms();
  if (!count) return console.log("Сообщений сегодня не было.");
  console.log(`Сообщений ${count}, к оплате ${rubles} ₽. Последние:`);
  table([["номер", "рублей", "текст"], ...messages.slice(-10).map(({ phone, rubles, text }) => [phone, rubles, text])]);
}
