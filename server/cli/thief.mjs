// Вор и честные люди четвёртого практикума. Одним и тем же кодом пользуются команда lab thief и проверка: что ученик видел,
// то ему и проверят. Ходит всё это только к серверу лаборатории: адрес прибит в http.mjs, снаружи передают один путь.
import { query } from "./db.mjs";
import { ask, neighbors, post } from "./http.mjs";
import { sleep } from "./world.mjs";

/** «Час» счётчиков в уроках 4-*, как в limits.ts ученика, в миллисекундах. */
export const HOUR = 6000;
/** Гостья Ольга: первая строка таблицы people. */
export const OLGA = { email: "olga@example.com", phone: "+79001000001", password: "sochi-veter-8919", name: "Ольга Белова" };

export const range = (count, from = 0) => Array.from({ length: count }, (_, i) => from + i);
/** Выполняет дела пачками: сразу тысяча соединений утомила бы и проверку, и сервер. */
export async function inBatches(items, size, work) {
  const results = [];
  for (let i = 0; i < items.length; i += size) results.push(...(await Promise.all(items.slice(i, i + size).map(work))));
  return results;
}

/** Адрес, с которого пришли. Прокси «Ключа» дописывает его последним; что написал гость, остаётся слева. */
export const from = (address, forged) => ({ "x-forwarded-for": forged ? `${forged}, ${address}` : address });
export const address = (n) => `198.51.${Math.floor(n / 250) % 250}.${(n % 250) + 1}`;

export const sms = () => neighbors("sms");
export const smsTo = async (phone) => (await sms()).messages.filter((message) => message.phone === phone);
export const askCode = (phone, where, options) => post("/codes", { phone }, { ...options, headers: from(where) });
export const login = (email, password, where, options) => post("/login", { email, password }, { ...options, headers: from(where) });

/** Пароль гостя с этим номером: тот же счёт, что и в database/attacks.sql. */
const WORDS = ["sochi", "leto", "more", "veter", "sosna", "kofe", "lodka", "maiak", "ozero", "gora"];
export const passwordOf = (id) => `${WORDS[(id - 1) % 10]}-${WORDS[((id - 1) * 7 + 3) % 10]}-${1000 + ((id * 7919) % 9000)}`;
export const emailOf = (id) => (({ 1: "olga", 2: "igor", 5: "lidia" })[id] ?? `guest${id}`) + "@example.com";

/** Браузер: помнит cookie и приходит всегда с одного адреса. */
export class Browser {
  constructor(where, cookies = {}) {
    this.where = where;
    this.cookies = { ...cookies };
  }

  async ask(method, path, body, options) {
    const line = Object.entries(this.cookies).map(([name, value]) => `${name}=${value}`).join("; ");
    const reply = await ask(method, path, { ...options, body, headers: { ...from(this.where), ...(line && { cookie: line }) } });
    for (const text of reply.headers?.["set-cookie"] ?? []) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(text);
      if (value) this.cookies[name] = value;
      else delete this.cookies[name];
    }
    return reply;
  }

  get(path) {
    return this.ask("GET", path);
  }

  post(path, body = {}, options) {
    return this.ask("POST", path, body, options);
  }
}

/** Письма, которые пришли на эту почту: { to, subject, text, html }. */
export const lettersTo = async (to) => (await neighbors("letters")).filter((letter) => letter.to === to);
export const codeIn = (letter) => /\d{6}/.exec(letter?.text ?? "")?.[0];

/** Ждёт начала следующего «часа»: атака не должна попасть на стык двух, иначе верное решение пропустит вдвое больше. */
export async function nextHour() {
  await sleep(HOUR - (Date.now() % HOUR) + 60);
}

/** Прошёл час с последней просьбы, как бы его ни считали: по часам, от первого раза или по каждому разу отдельно. */
export const hourLater = () => sleep(HOUR + 300);

/** Сдвигает журнал трат в прошлое. */
export const ageSms = (interval) => query("UPDATE sms_log SET sent_at = sent_at - $1::interval", [interval]);

/** «200», «429 «Слишком часто…»», «ответа нет: вышел срок». */
export const said = ({ status, body, error }) =>
  status === 0 ? `ответа нет: ${error}` : `${status}${body?.title ?? body?.message ? ` «${body.title ?? body.message}»` : ""}`;
export const passed = ({ status }) => status >= 200 && status < 300;
export { ask, post };
