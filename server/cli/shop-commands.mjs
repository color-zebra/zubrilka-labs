// Команды ученика в уроках 5-*: книга платёжного сервиса, его настроение и свой запрос.
import { PAY_MODES } from "../app/pay-sign.mjs";
import { currentLesson, query } from "./db.mjs";
import { table } from "./gauges.mjs";
import { ask } from "./http.mjs";
import { age, BOOKING, PAYMENT, postOffice, said, service, serviceBook, setMail } from "./shop.mjs";
import { freshCode } from "./thief-commands.mjs";
import { Stop } from "./world.mjs";

const NOW = {
  отвечает: "Сервис отвечает быстро и о каждой оплате присылает одно сообщение.",
  молчит: "Гости платят, а сообщений об этом сервис не присылает: их съедает фильтр.",
  дважды: "О каждой оплате сервис присылает два сообщения сразу.",
  раньше: "Деньги списываются сразу, и сообщение приходит раньше, чем сервис ответит на просьбу завести платёж.",
  поздно: "Просьбу завести платёж сервис выполняет, а ответа не присылает.",
  отказывает: "На каждую просьбу сервис отвечает ошибкой 500.",
};

export async function pay(mode) {
  if (mode) {
    if (!PAY_MODES.includes(mode)) throw new Stop(`Как работать сервису? Например: lab pay молчит. Варианты: ${PAY_MODES.join(", ")}.`);
    await service("set", { mode });
    return console.log(NOW[mode]);
  }
  const { mode: today, payments, messages } = await serviceBook();
  console.log(`Платёжный сервис сейчас: ${today}. ${payments.length ? "Его книга:" : "Платежей в его книге нет."}`);
  if (payments.length) {
    table([["у сервиса", "наш номер", "рублей", "платёж", "наш сервер ответил на сообщение"], ...payments.slice(-15).map(({ id, order, amount, status }) => [
      id, order, amount, PAYMENT[status],
      messages.filter((message) => message.order === order).flatMap(({ tries }) => tries.map((one) => one.status || "не ответил")).join(", ") || "сообщений не было",
    ])]);
  }
}

const MAIL = {
  отвечает: "Почта принимает письма и сразу отвечает.",
  молчит: "Почта не принимает писем и ничего не отвечает.",
  поздно: "Почта письма принимает, а ответа не присылает.",
  отказывает: "На каждое письмо почта отвечает ошибкой 500.",
};
export async function mail(mode) {
  if (mode) {
    if (!MAIL[mode]) throw new Stop(`Как работать почте? Например: lab mail молчит. Варианты: ${Object.keys(MAIL).join(", ")}.`);
    await setMail({ mode });
    return console.log(MAIL[mode]);
  }
  const { mode: today, letters } = await postOffice();
  console.log(`Почта сейчас: ${today}. ${letters.length ? `Писем ушло ${letters.length}, последние:` : "Писем не было."}`);
  if (letters.length) table([["кому", "тема"], ...letters.slice(-15).map(({ to, subject }) => [to, subject])]);
}

/** Время вперёд: всё, что записано, стало старше. */
export async function later(value) {
  const minutes = Number(value);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) throw new Stop("На сколько минут вперёд? Например: lab later 5, от 1 до 1440.");
  await age(minutes);
  console.log(`Прошло минут: ${minutes}. Все брони и платежи стали на столько старше.`);
}

const roubles = (kopecks) => (kopecks / 100).toFixed(2);
/** Две книги рядом: наша и сервиса. */
export async function books() {
  const ours = await query("SELECT p.id, p.amount, p.status, b.status AS booking FROM payments p JOIN bookings b ON b.id = p.booking_id ORDER BY p.created_at");
  const { payments, refunds } = await serviceBook();
  const ids = [...new Set([...ours.map(({ id }) => id), ...payments.map(({ order }) => order)])];
  if (!ids.length) return console.log("Обе книги пусты: никто ещё не платил.");
  table([["номер", "у нас", "у сервиса", "вернули", "бронь"], ...ids.slice(-20).map((id) => {
    const mine = ours.find((one) => one.id === id);
    const theirs = payments.filter(({ order }) => order === id);
    const back = refunds.filter(({ payment, status }) => status === "succeeded" && theirs.some((one) => one.id === payment)).reduce((sum, { amount }) => sum + Number(amount), 0);
    return [
      id, mine ? `${roubles(mine.amount)}, ${PAYMENT[mine.status]}` : "нет такого",
      theirs.map(({ amount, status }) => `${amount}, ${PAYMENT[status]}`).join(" и ") || "нет такого",
      back ? back.toFixed(2) : "—", mine ? BOOKING[mine.booking] : "—",
    ];
  })]);
  // Сверять день сервер научится в уроке 5-3.
  if (/^5-[12]$/.test(await currentLesson())) return;
  const [last] = await query("SELECT day, payments, differences FROM checks ORDER BY id DESC LIMIT 1");
  const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  console.log(last ? `\nПоследняя сверка: день ${last.day}, платежей в отчёте ${last.payments}, расхождений ${last.differences}.` : `\nСверки ещё не было. Сверить сегодняшний день: lab send POST /books/${today}`);
}

/** Дела, которые сервер завёл для поддержки. */
export async function cases() {
  const rows = await query("SELECT payment_id, reason FROM cases ORDER BY created_at");
  if (!rows.length) return console.log("У поддержки дел нет.");
  table([["платёж", "в чём дело"], ...rows.map(({ payment_id, reason }) => [payment_id, reason])]);
}

const PHOTO = { waiting: "ждём файл", checking: "проверяем", shown: "видят гости", gone: "удалено" };
/** Что записано о фото и что на самом деле лежит в хранилище. */
export async function photos() {
  const { storage } = await import("./storage.mjs");
  const files = await storage.list().catch(() => {
    throw new Stop("Хранилище файлов не отвечает. Поднимите его: docker compose --profile outside up -d --wait");
  });
  const rows = await query("SELECT id, flat_id, key, status FROM photos ORDER BY id");
  const kept = new Set((await query("SELECT key FROM inspection_photos")).map(({ key }) => key));
  if (!files.length && !rows.length) return console.log("Фотографий нет: ни записей, ни файлов.");
  const size = (key) => files.find((file) => file.key === key)?.size;
  table([["фото", "квартира", "байт", "что записано", "файл"],
    ...rows.map(({ id, flat_id, key, status }) => [id, flat_id, size(key) ?? "файла нет", PHOTO[status], key]),
    ...files.filter(({ key }) => !rows.some((row) => row.key === key)).map(({ key, size: bytes }) => ["—", "—", bytes, kept.has(key) ? "снимок «Осмотра»" : key.startsWith("trash/") ? "в корзине" : "ничей: записи нет", key])]);
}

const HOW = "Например: lab send POST /bookings/1/pay amount=100";
/** Один запрос к своему серверу. Чужих адресов команда не принимает. */
export async function send([method, path, ...pairs]) {
  if (/^https?:|^\/\//i.test(path ?? "")) throw new Stop("Команда ходит только к серверу лаборатории на вашем компьютере. Назовите путь, без адреса сайта. " + HOW);
  if (/^[a-z]:[\\/]/i.test(path ?? "")) throw new Stop("Git Bash подменил путь: вместо /bookings пришло что-то вроде C:/…/bookings. Заведите команду lab так, как в уроке 5-1, вместе со словом MSYS_NO_PATHCONV=1.");
  if (!/^(GET|POST|PATCH|PUT|DELETE)$/.test(method ?? "") || !path?.startsWith("/")) throw new Stop(`Назовите метод и путь. ${HOW}`);
  const { as, ...body } = Object.fromEntries(pairs.map((pair) => {
    const at = pair.indexOf("=");
    if (at < 1) throw new Stop(`Не понял «${pair}»: ждал поле=значение. ${HOW}`);
    return [pair.slice(0, at), pair.slice(at + 1)];
  }));
  const guest = as && /^(?:guest)?(\d+)$/.exec(as)?.[1];
  if (as && !guest) throw new Stop(`Не знаю гостя «${as}». Есть guest1 … guest60.`);
  await freshCode();
  const reply = await ask(method, path, { body: method === "GET" ? undefined : body, headers: guest ? { "x-guest": guest } : {} });
  console.log(typeof reply.body === "object" && reply.body ? `${reply.status} ${JSON.stringify(reply.body, null, 2)}` : `${said(reply)}${reply.body ? ` ${reply.body}` : ""}`);
}
