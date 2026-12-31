// Команды ученика в уроках 5-*: книга платёжного сервиса, его настроение и свой запрос.
import { PAY_MODES } from "../app/pay-sign.mjs";
import { table } from "./gauges.mjs";
import { ask } from "./http.mjs";
import { PAYMENT, postOffice, said, service, serviceBook, setMail } from "./shop.mjs";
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
  const reply = await ask(method, path, { body: method === "GET" ? undefined : body, headers: guest ? { "x-guest": guest } : {} });
  console.log(typeof reply.body === "object" && reply.body ? `${reply.status} ${JSON.stringify(reply.body, null, 2)}` : `${said(reply)}${reply.body ? ` ${reply.body}` : ""}`);
}
