// Общее для проверок второго практикума: правило цены, сосчитанное здесь заново, брони и записи о деньгах.
import { query, withDb } from "./db.mjs";
import { ask, get, post } from "./http.mjs";

const DAY = 86_400_000;
export const addDays = (day, count) => new Date(Date.parse(day) + count * DAY).toISOString().slice(0, 10);
export const rub = (value) => (Number.isFinite(value) ? `${String(value).replace(/\B(?=(\d{3})+$)/g, " ")} ₽` : JSON.stringify(value));

/** Верная цена в целых числах. exact: false — ровно половина рубля, её округляют по-разному, и такие поездки не спрашиваем. */
export function rightPrice({ checkIn, checkOut }, { nightPrice, weekDiscount }) {
  let sum = 0;
  let nights = 0;
  let exact = true;
  for (let day = checkIn; day < checkOut; day = addDays(day, 1)) {
    const weekend = [0, 6].includes(new Date(day).getUTCDay());
    if (weekend && (nightPrice * 11) % 10 === 5) exact = false;
    sum += weekend ? Math.round((nightPrice * 11) / 10) : nightPrice;
    nights += 1;
  }
  if (nights >= 7) {
    if ((sum * (100 - weekDiscount)) % 100 === 50) exact = false;
    sum = Math.round((sum * (100 - weekDiscount)) / 100);
  }
  return { price: sum, nights, exact };
}

const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const DAYS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const say = (day) => `${DAYS[new Date(day).getUTCDay()]} ${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
/** «с пт 5 декабря по пт 12 декабря» */
export const sayTrip = ({ checkIn, checkOut }) => `с ${say(checkIn)} по ${say(checkOut)}`;

/** Поездка на count ночей с такого-то дня. */
export const trip = (checkIn, count) => ({ checkIn, checkOut: addDays(checkIn, count) });

/** Квартира вместе с условиями её заказчика. */
export async function flatOf(id) {
  const [flat] = await query(
    `SELECT f.id, f.tenant_id AS "tenantId", f.host_id AS "hostId", f.night_price AS "nightPrice", t.week_discount AS "weekDiscount", t.name AS tenant
     FROM flats AS f JOIN tenants AS t ON t.id = f.tenant_id WHERE f.id = $1`,
    [id],
  );
  return flat;
}

export const pagePrice = (flatId, { checkIn, checkOut }, options) => get(`/flats/${flatId}/price?checkIn=${checkIn}&checkOut=${checkOut}`, options);

let guest = 0;
export const newBooking = (flatId, dates, more = {}) => ({ flatId, guestName: "Ольга", guestEmail: `olga${(guest += 1)}@example.com`, ...dates, ...more });
export const book = (flatId, dates, options, more) => post("/bookings", newBooking(flatId, dates, more), options);

export const bookingRow = async (id) => (await query("SELECT * FROM bookings WHERE id = $1", [id]))[0];

/** Сколько по записям о деньгах заплатил гость и начислено хозяину. */
export async function money(bookingId) {
  const rows = await query("SELECT who, sum(amount)::integer AS sum FROM money_entries WHERE booking_id = $1 GROUP BY who", [bookingId]);
  const of = (who) => rows.find((row) => row.who === who)?.sum ?? 0;
  return { guest: of("guest"), host: of("host") };
}

/**
 * На время работы роняет базу в нужном месте: таблица, событие и, если надо, условие на строку. deferred — падает не сама запись,
 * а фиксация транзакции: до неё всё идёт как обычно.
 */
export async function whileFailing({ table, event, when, deferred }, work) {
  await query("CREATE OR REPLACE FUNCTION lab_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'проверка оборвала запись'; END $$");
  await query(
    `CREATE ${deferred ? "CONSTRAINT " : ""}TRIGGER lab_fail ${deferred ? "AFTER" : "BEFORE"} ${event} ON ${table}
     ${deferred ? "DEFERRABLE INITIALLY DEFERRED" : ""} FOR EACH ROW ${when ? `WHEN (${when})` : ""} EXECUTE FUNCTION lab_fail()`,
  );
  try {
    return await work();
  } finally {
    await query(`DROP TRIGGER lab_fail ON ${table}`);
  }
}

/** Брони прямо в базе, мимо сервера: count штук подряд по две ночи, оплаченные как положено. Возвращает номера. */
export async function putBookings(flatId, checkIn, count) {
  const flat = await flatOf(flatId);
  const ids = [];
  await withDb(async (db) => {
    for (let n = 0; n < count; n += 1) {
      const dates = trip(addDays(checkIn, n * 3), 2);
      const { price } = rightPrice(dates, flat);
      const { rows } = await db.query(
        `WITH made AS (
           INSERT INTO bookings (tenant_id, flat_id, guest_name, guest_email, check_in, check_out, night_price, week_discount, free_days, price)
           SELECT f.tenant_id, f.id, 'Гость', $2, $3, $4, f.night_price, t.week_discount, t.free_days, $5
           FROM flats AS f JOIN tenants AS t ON t.id = f.tenant_id WHERE f.id = $1
           RETURNING id, tenant_id, price
         ), paid AS (
           INSERT INTO money_entries (tenant_id, booking_id, host_id, who, amount, reason)
           SELECT made.tenant_id, made.id, $6, who, CASE who WHEN 'guest' THEN made.price ELSE round(made.price * 0.9) END, 'booking'
           FROM made, (VALUES ('guest'), ('host')) AS side (who)
         ) SELECT id FROM made`,
        [flatId, `row${flatId}-${n}@example.com`, dates.checkIn, dates.checkOut, price, flat.hostId],
      );
      ids.push(rows[0].id);
    }
  });
  return ids;
}

/** Чем ответил сервер — одной строкой для замечания. */
export const answer = ({ status, body, error }) => (status ? `${status}${body?.title || body?.message ? ` «${body.title ?? body.message}»` : ""}` : `«нет ответа: ${error}»`);
export const ok = ({ status }) => status === 200 || status === 201;
export { ask };
