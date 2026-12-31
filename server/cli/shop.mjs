// Гости, платёжный сервис и книги пятого практикума. Одним кодом пользуются команды ученика и проверка.
import { eventBody, signature } from "../app/pay-sign.mjs";
import { query } from "./db.mjs";
import { get, post } from "./http.mjs";
import { until } from "./measure.mjs";
import { PAYMENTS, Stop } from "./world.mjs";

const NO_OUTSIDE = "Чужие системы не отвечают. Поднимите их: docker compose --profile outside up -d --wait";

/** Просьба к платёжному сервису не от сервера, а от нас: настроить, заплатить за гостя, посмотреть книгу. */
export async function service(what, body) {
  const response = await fetch(`${PAYMENTS}/${what}`, body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw new Stop(NO_OUTSIDE);
  });
  return response.json();
}
export const cleanShop = () => service("reset", {});
/** Книга сервиса: { payments, refunds, calls, messages }. */
export const serviceBook = () => service("state");

/** Почтовый сервис: { letters, calls } и его настройки. */
export const postOffice = () => service("mail");
export const setMail = (settings) => service("mail", settings);

export const as = (guest) => ({ headers: { "x-guest": String(guest) } });
/** «200», «409 «Такой квартиры нет»», «ответа нет: вышел срок». */
export const said = ({ status, body, error }) =>
  status === 0 ? `ответа нет: ${error}` : `${status}${body?.title ?? body?.message ? ` «${body.title ?? body.message}»` : ""}`;
/** Подробности ошибки 500 сервер пишет только в журнал. */
export const journal = ({ status }) => (status >= 500 ? " Причина — в журнале: docker compose logs server." : "");
export const ok = ({ status }) => status >= 200 && status < 300;
export const money = (kopecks) => `${(kopecks / 100).toLocaleString("ru-RU", { minimumFractionDigits: kopecks % 100 ? 2 : 0, maximumFractionDigits: 2 })} ₽`;

/** Гость бронирует: по умолчанию три ночи с 4 июля. */
export async function book(guest, flatId, { day = "2033-07-04", nights = 3 } = {}) {
  const reply = await post("/bookings", { flatId, day, nights }, as(guest));
  if (!ok(reply)) throw new Stop(`Гость ${guest} бронирует квартиру ${flatId}, а сервер отвечает ${said(reply)}.${journal(reply)}`);
  return { ...reply.body, guest };
}

/** Гость нажимает «Оплатить». Страница присылает сумму, какую показала; amount — подделать её. */
export const pressPay = (booking, { amount = booking.total, ...options } = {}) =>
  post(`/bookings/${booking.id}/pay`, { amount }, { ...as(booking.guest), ...options });

/** Забронировал и дошёл до страницы оплаты: { booking, id, serviceId }. id — наш номер платежа, serviceId — номер у сервиса. */
export async function goPay(guest, flatId, options) {
  const booking = await book(guest, flatId, options);
  const reply = await pressPay(booking);
  if (!ok(reply)) throw new Stop(`Гость ${guest} нажимает «Оплатить», а сервер отвечает ${said(reply)}.${journal(reply)}`);
  return { booking, id: reply.body.payment, serviceId: reply.body.page.split("/").at(-1) };
}

/** Гость заплатил, или банк ему отказал. now — не ждать, пока сообщение дойдёт до сервера. */
export const settle = (serviceId, status = "succeeded", now = false) => service("settle", { id: serviceId, status, now });

/** Гость вернулся на сайт: открыл страницу «Спасибо», и она спросила о платеже. */
export async function comeBack(id) {
  const page = await get(`/thanks?payment=${id}`);
  if (!ok(page)) throw new Stop(`Гость вернулся на страницу /thanks, а сервер отвечает ${said(page)}.`);
  const reply = await get(`/payments/${id}`);
  if (!ok(reply)) throw new Stop(`Страница спрашивает о платеже ${id}, а сервер отвечает ${said(reply)}.`);
  return reply.body;
}

const one = async (sql, value) => (await query(sql, [value]))[0];
export const bookingOf = (id) => one("SELECT * FROM bookings WHERE id = $1", id);
export const paymentOf = (id) => one("SELECT * FROM payments WHERE id = $1", id);
export const casesOf = (id) => query("SELECT reason FROM cases WHERE payment_id = $1", [id]);
export const cancelBooking = (id) => query("UPDATE bookings SET status = 'cancelled' WHERE id = $1", [id]);

/** Как называются состояния брони и платежа по-человечески. */
export const BOOKING = { waiting: "ждёт оплаты", confirmed: "подтверждена", cancelled: "снята" };
export const PAYMENT = { waiting: "ждёт", succeeded: "прошёл", failed: "не прошёл" };

let sent = 0;
/** Сообщение, каким его прислал бы сервис. */
export const eventAbout = ({ id, serviceId, booking }, type = "succeeded", more = {}) => ({
  id: `evt_${7100 + (sent += 1)}`, type: `payment.${type}`, payment: serviceId, order: id,
  amount: `${booking.total / 100}.00`, payer: "Дарья Ёлкина", ...more,
});
/** Прислать сообщение серверу самим. header — своя подпись вместо настоящей, raw — своё тело. */
export function tell(event, { raw = eventBody(event), header = signature(raw), timeout } = {}) {
  return post("/payment-events", Buffer.from(raw), { timeout, headers: { "content-type": "application/json", ...(header && { "pay-signature": header }) } });
}

/** Брони, которые ждут оплаты, прямо в базе, мимо сервера и сервиса: count штук, вид — как у goPay. from — чтобы не попасть на занятые ночи. */
export async function putWaiting(count, from = 0) {
  const rows = await query(
    `WITH b AS (INSERT INTO bookings (flat_id, guest_id, day, nights, total)
       SELECT n % 60 + 1, n % 60 + 1, date '2033-09-01' + n / 60 * 2, 2, f.price * 2 FROM generate_series($2::integer, $2::integer + $1::integer - 1) AS n JOIN flats f ON f.id = n % 60 + 1 RETURNING *)
     INSERT INTO payments (id, booking_id, amount, service_id)
     SELECT 'p-' || nextval('payment_numbers'), id, total, 'pay_put' || id FROM b RETURNING *`,
    [count, from],
  );
  return rows.map(({ id, booking_id, amount, service_id }) => ({ id, serviceId: service_id, booking: { id: booking_id, total: Number(amount) } }));
}

/** Прошло столько минут: брони и платежи стали старше. Без номеров — все, с номерами — только эти брони. */
export async function age(minutes, bookingIds = null) {
  await query("UPDATE payments SET created_at = created_at - make_interval(mins => $1) WHERE $2::integer[] IS NULL OR booking_id = ANY($2)", [minutes, bookingIds]);
  await query("UPDATE bookings SET created_at = created_at - make_interval(mins => $1) WHERE $2::integer[] IS NULL OR id = ANY($2)", [minutes, bookingIds]);
}

/** Возвраты, которые сервис выполнил по этому платежу. */
export const refundsOf = async (serviceId) => (await serviceBook()).refunds.filter(({ payment, status }) => payment === serviceId && status === "succeeded");
/** Письма этому гостю. */
export const lettersTo = async (guest) => (await postOffice()).letters.filter(({ to }) => to === `guest${guest}@example.com`);

/** Ждёт, пока бронь станет такой. false — не дождались. */
export const bookingTurns = (id, status, ms = 5000) => until(async () => (await bookingOf(id)).status === status, ms);
