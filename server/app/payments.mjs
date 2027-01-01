// Платёжный сервис пятого практикума: страница оплаты для гостя, обращения сервера и подписанные сообщения о том, что случилось.
// У него своя книга. По ней проверка и считает деньги, а не по тому, что думает «Ключ».
// Первая часть адреса — чей это магазин (student или selftest): у самопроверки свои платежи и свои настройки.
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { eventBody, signature } from "./pay-sign.mjs";
import { emptyTrap, newPostOffice, takeLetter } from "./post-office.mjs";

const siteOf = (owner) => `http://${owner === "student" ? "server" : `server-${owner}`}:3000`;
const newShop = (owner) => ({
  site: siteOf(owner), gone: false, mode: "отвечает",
  /** Сколько думает над просьбой, мс, и через сколько после оплаты шлёт сообщение. */
  delay: 50, messageDelay: 300,
  /** Сколько ждёт ответа на сообщение и когда повторяет. В жизни повторяют раз в час, сутки. */
  patience: 3000, repeat: 2000,
  /** Как ответить на ближайшие вопросы о платеже, по одному: "отвечает", "отказывает", "молчит" или { status }. Потом — как обычно. */
  answers: [],
  /** Наши номера, о которых сервис не отвечает вовсе. */
  silentAbout: [],
  /** То же для возвратов: "отвечает", "отказывает", "молчит", "поздно", "денег нет". */
  refundPlan: [],
  payments: [], refunds: [],
  /** Каждая просьба сервера и каждое наше сообщение: { what, … }. */
  calls: [], messages: [],
  mail: newPostOffice(),
});
const shops = new Map();
const shopOf = (owner) => shops.get(owner) ?? shops.set(owner, newShop(owner)).get(owner);

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const code = (prefix) => `${prefix}_${randomBytes(4).toString("hex")}`;
const send = (response, status, body) =>
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(body));
const html = (response, status, body) => response.writeHead(status, { "content-type": "text/html; charset=utf-8" }).end(body);

async function readBody(request) {
  let text = "";
  for await (const chunk of request) text += chunk;
  if (!text) return {};
  return /^application\/x-www-form-urlencoded/.test(request.headers["content-type"] ?? "") ? Object.fromEntries(new URLSearchParams(text)) : JSON.parse(text);
}

/** Одна попытка доставить сообщение. Возвращает код ответа, 0 — ответа не дождались. */
async function deliver(shop, message) {
  const began = Date.now();
  const answer = await fetch(`${shop.site}/payment-events`, {
    method: "POST", headers: { "content-type": "application/json", "pay-signature": signature(message.raw) }, body: message.raw,
    signal: AbortSignal.timeout(shop.patience),
  }).catch(() => null);
  message.tries.push({ at: began, ms: Date.now() - began, status: answer?.status ?? 0 });
  return answer?.ok ?? false;
}

/** Сообщение повторяют, пока сервер не ответит 200: ещё пять раз. Время в подписи каждый раз новое, как в жизни. */
async function tell(shop, event) {
  if (shop.mode === "молчит") return;
  const message = { id: event.id, type: event.type, order: event.order, raw: eventBody(event), tries: [] };
  shop.messages.push(message);
  for (let attempt = 0; attempt < 6 && !shop.gone; attempt += 1) {
    if (await deliver(shop, message)) return;
    await pause(shop.repeat);
  }
}

const eventOf = (payment, status = payment.status) => ({
  id: code("evt"), type: `payment.${status}`, payment: payment.id, order: payment.order, amount: payment.amount, payer: "Дарья Ёлкина",
});

/** Гость заплатил, или банк ему отказал. */
async function settle(shop, payment, status) {
  if (payment.status !== "waiting") return;
  payment.status = status;
  payment.at = Date.now();
  if (shop.mode !== "раньше") await pause(shop.messageDelay);
  const event = eventOf(payment);
  if (shop.mode !== "дважды") return tell(shop, event);
  await Promise.all([tell(shop, event), tell(shop, event)]);
}

const amountOk = (amount) => /^\d+\.\d{2}$/.test(amount ?? "") && Number(amount) > 0;
const kopecks = (amount) => Number(amount.replace(".", ""));
/** Комиссия 2,4 %: с каждого платежа отдельно, половина копейки — вверх. */
const feeOf = (amount) => {
  const fee = Math.floor((kopecks(amount) * 24 + 500) / 1000);
  return `${Math.floor(fee / 100)}.${String(fee % 100).padStart(2, "0")}`;
};
/** День по Москве: она на три часа впереди всемирного времени. */
const dayOf = (at) => new Date(at + 3 * 3_600_000).toISOString().slice(0, 10);
const showRefund = ({ id, order, payment, amount, status, reason }) => ({ id, order, payment, amount, status, ...(reason && { reason }) });
const show = (payment) => payment && { id: payment.id, order: payment.order, amount: payment.amount, status: payment.status };

/** Знакомый ключ повтора: отвечаем то же, что в первый раз, и ничего нового не делаем. */
const known = (list, key) => key && list.find((one) => one.key === key);

const API = {
  async "POST payments"(shop, { body, key, reply, response }) {
    if (!amountOk(body.amount) || !body.order) return reply(400, { error: "Нужны order и amount: ваш номер и сумма вида «12600.00»" });
    if (shop.mode === "отказывает") return reply(500, { error: "Сервис сломался" });
    let payment = known(shop.payments, key);
    if (!payment) {
      payment = { id: code("pay"), key, order: body.order, amount: body.amount, back: body.returnUrl ?? null, status: "waiting", created: Date.now(), at: null };
      shop.payments.push(payment);
      // Банк гостя уже связан с сервисом: деньги списались сразу, и сообщение уходит раньше ответа.
      if (shop.mode === "раньше") {
        void settle(shop, payment, "succeeded");
        await pause(700);
      }
    }
    if (shop.mode === "поздно") return;
    await pause(shop.delay);
    if (!response.destroyed) reply(200, { ...show(payment), page: `/pay/${payment.id}` });
  },

  /** ?order=p-1 — платежи с этим номером: их бывает и ни одного, и два. */
  async "GET payments"(shop, { url, reply }) {
    const plan = shop.answers.shift() ?? (["молчит", "дважды", "раньше", "поздно"].includes(shop.mode) ? "отвечает" : shop.mode);
    if (plan === "молчит" || shop.silentAbout.includes(url.searchParams.get("order"))) return;
    if (plan === "отказывает") return reply(500, { error: "Сервис сломался" });
    await pause(shop.delay);
    const found = shop.payments.filter(({ order }) => order === url.searchParams.get("order")).map(show);
    reply(200, { payments: plan.status ? found.map((payment) => ({ ...payment, status: plan.status })) : found });
  },

  /** { payment, amount, order }: номер платежа у сервиса, сколько вернуть и, если есть, номер возврата у магазина. */
  async "POST refunds"(shop, { body, key, reply, response }) {
    const payment = shop.payments.find(({ id }) => id === body.payment);
    if (!payment || !amountOk(body.amount)) return reply(400, { error: "Нужны payment, номер платежа, и amount вида «12600.00»" });
    const plan = shop.refundPlan.shift() ?? (shop.mode === "отказывает" ? shop.mode : "отвечает");
    if (plan === "молчит") return;
    if (plan === "отказывает") return reply(500, { error: "Сервис сломался" });
    let refund = known(shop.refunds, key);
    if (!refund) {
      const returned = shop.refunds.filter((one) => one.payment === payment.id && one.status === "succeeded").reduce((sum, { amount }) => sum + kopecks(amount), 0);
      if (payment.status !== "succeeded" || returned + kopecks(body.amount) > kopecks(payment.amount)) return reply(400, { error: "Возвращаете больше, чем заплатили" });
      refund = { id: code("rf"), key, payment: payment.id, order: body.order ?? null, amount: body.amount, status: plan === "денег нет" ? "failed" : "succeeded", ...(plan === "денег нет" && { reason: "мало денег на балансе" }), at: Date.now() };
      shop.refunds.push(refund);
    }
    if (plan === "поздно") return;
    await pause(shop.delay);
    if (!response.destroyed) reply(200, showRefund(refund));
  },

  /** ?day=2033-05-15 — всё, что прошло за день по московскому времени. */
  async "GET report"(shop, { url, reply }) {
    if (shop.mode === "отказывает") return reply(500, { error: "Сервис сломался" });
    const today = ({ status, at }) => status === "succeeded" && dayOf(at) === url.searchParams.get("day");
    reply(200, {
      payments: shop.payments.filter(today).map(({ order, id, amount }) => ({ order, payment: id, amount, fee: feeOf(amount) })),
      refunds: shop.refunds.filter(today).map(({ order, id, payment, amount }) => ({ order, refund: id, payment, amount })),
    });
  },
};

async function serveApi(shop, name, request, response, url) {
  const act = API[`${request.method} ${name}`];
  if (!act) return send(response, 404, { error: "Такого у сервиса нет" });
  const body = request.method === "POST" ? await readBody(request).catch(() => ({})) : {};
  const call = { what: `${request.method} ${name}`, order: body.order ?? url.searchParams.get("order"), amount: body.amount ?? null, key: request.headers["idempotency-key"] ?? null, at: Date.now(), status: null };
  shop.calls.push(call);
  response.on("close", () => (call.status ??= "не дождались"));
  const reply = (status, answer) => {
    call.status = status;
    send(response, status, answer);
  };
  return act(shop, { body, key: call.key, reply, response, url });
}

const rubles = (amount) => `${Number(amount).toLocaleString("ru-RU", { minimumFractionDigits: 2 })} ₽`;
/** Рисунок вместо настоящего QR-кода: телефон его не прочтёт, и слава богу. */
const picture = (id) => {
  const bits = [...Buffer.from(id.repeat(8))].flatMap((byte) => [byte & 1, byte & 2, byte & 4]);
  return `<svg viewBox="0 0 15 15" width="180" height="180" aria-label="Учебный QR-код">${bits.slice(0, 225).map((bit, i) => (bit ? `<rect x="${i % 15}" y="${Math.floor(i / 15)}" width="1" height="1"/>` : "")).join("")}</svg>`;
};
const page = (title, body) => `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<style>body{font:18px/1.5 system-ui;max-width:26rem;margin:2rem auto;padding:0 1rem;color:#1c2430;background:#f4f6fa}main{background:#fff;padding:1.5rem;border-radius:12px}button{font:inherit;padding:.6rem 1rem;margin:.5rem .5rem 0 0;border-radius:8px;border:1px solid #8892a6;background:#fff;cursor:pointer}button.main{background:#1d5fd0;border-color:#1d5fd0;color:#fff}small{color:#5b6577}</style><main>${body}</main></html>`;

const DONE = { succeeded: "Деньги списаны", failed: "Банк отказал" };
function payPage(shop, payment) {
  if (payment.status !== "waiting") {
    return page("Платёжный сервис", `<h1>${DONE[payment.status]}</h1>${payment.back ? `<p><a href="${payment.back}">Вернуться в «Ключ»</a></p>` : ""}<p><small>Платёж ${payment.id}</small></p>`);
  }
  return page("Платёжный сервис", `<small>Платёжный сервис, учебный. Это уже не «Ключ».</small><h1>${rubles(payment.amount)}</h1><p>Магазин «Ключ», заказ ${payment.order}</p>${picture(payment.id)}
<form method="post"><button class="main" name="say" value="yes">Оплатить в банке</button><button name="say" value="yes-close">Оплатить и закрыть вкладку</button><button name="say" value="no">Банк отказал</button></form>`);
}

const findPayment = (id) => {
  for (const shop of shops.values()) {
    const payment = shop.payments.find((one) => one.id === id);
    if (payment) return { shop, payment };
  }
  return null;
};

async function servePage(id, request, response) {
  const found = findPayment(id);
  if (!found) return html(response, 404, page("Платёжный сервис", "<h1>Такого платежа нет</h1><p>Проверка или команда start начинают платёжный сервис с чистой книги.</p>"));
  const { shop, payment } = found;
  if (request.method !== "POST") return html(response, 200, payPage(shop, payment));
  const { say } = await readBody(request);
  void settle(shop, payment, say === "no" ? "failed" : "succeeded");
  if (say === "yes-close") return html(response, 200, page("Платёжный сервис", "<h1>Деньги списаны</h1><p>Гость закрыл вкладку и на сайт «Ключа» не вернулся. Закройте и вы.</p>"));
  if (!payment.back) return html(response, 200, payPage(shop, payment));
  response.writeHead(303, { location: payment.back }).end();
}

/** Что просит проверка или команда lab: настроить, заплатить за гостя, отправить своё сообщение. */
const CONTROL = {
  "GET state": (shop) => ({ mode: shop.mode, payments: shop.payments, refunds: shop.refunds, calls: shop.calls, messages: shop.messages }),
  "POST set": (shop, settings) => (Object.assign(shop, settings), { ok: true }),
  /** Гость платит: { id, status }. now — не ждать, пока сообщение дойдёт. */
  "POST settle": async (shop, { id, status = "succeeded", now }) => {
    const payment = shop.payments.find((one) => one.id === id);
    if (!payment) return { ok: false };
    const work = settle(shop, payment, status);
    if (!now) await work;
    return { ok: true };
  },
  "GET mail": ({ mail }) => mail,
  "POST mail": ({ mail }, settings) => (Object.assign(mail, settings), { ok: true }),
  /** Поменять запись в книге сервиса молча: { id, … }. */
  "POST rewrite": (shop, { id, ...changes }) => ({ ok: Boolean(Object.assign(shop.payments.find((one) => one.id === id) ?? {}, changes).id) }),
  /** Платёж, о котором «Ключ» сервис не просил. Можно и список. */
  "POST put": (shop, payment) => {
    const [first] = [payment].flat().map((one) => {
      const full = { id: code("pay"), key: null, back: null, status: "waiting", created: Date.now(), at: null, ...one };
      shop.payments.push(full);
      return full;
    });
    return first;
  },
};

createServer(async (request, response) => {
  const url = new URL(request.url, "http://payments");
  const [, first, second, third] = url.pathname.split("/");
  response.on("error", () => {});
  try {
    if (first === "health") return send(response, 200, { ok: true });
    if (first === "pay") return await servePage(second, request, response);
    if (!first || !second) return html(response, 404, page("Платёжный сервис", "<h1>Здесь только страницы оплаты</h1><p>Их открывает кнопка «Оплатить» на сайте «Ключа»: http://localhost:54400</p>"));
    if (second === "reset") {
      if (shops.has(first)) shops.get(first).gone = true;
      shops.delete(first);
      if (first === "student") await emptyTrap();
      return send(response, 200, { ok: true });
    }
    if (second === "v1") return await serveApi(shopOf(first), third, request, response, url);
    if (second === "mail" && third === "send") return await takeLetter(shopOf(first).mail, await readBody(request).catch(() => null), request.headers["idempotency-key"] ?? null, response, first === "student");
    const act = CONTROL[`${request.method} ${second}`];
    if (!act) return send(response, 404, { error: "Нет такого адреса" });
    send(response, 200, await act(shopOf(first), request.method === "POST" ? await readBody(request) : null));
  } catch (error) {
    if (!response.headersSent) send(response, 500, { error: error.message });
  }
}).listen(4000);
console.log("Платёжный сервис готов: http://localhost:54440");
