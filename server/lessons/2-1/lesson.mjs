import { addDays, answer, book, bookingRow, flatOf, money, ok, pagePrice, rightPrice, rub, sayTrip, trip } from "../../cli/design.mjs";
import { query } from "../../cli/db.mjs";
import { get, post } from "../../cli/http.mjs";
import { swap } from "../swap.mjs";

/** Пятьдесят поездок вразброс: от одной ночи до двух недель, с любого дня недели. */
const manyTrips = Array.from({ length: 50 }, (_, n) => trip(addDays("2032-02-02", n * 17), 1 + ((n * 5) % 14)));
const terms = ({ tenant, nightPrice, weekDiscount }, nights) =>
  `«${tenant}», цена ночи ${rub(nightPrice)}, ночей ${nights}${nights >= 7 ? `, скидка ${weekDiscount} %` : ""}`;

/** Сверяет страницу с правилом; null — всё верно. */
async function wrongPage(flatId, dates) {
  const flat = await flatOf(flatId);
  const right = rightPrice(dates, flat);
  if (!right.exact) return null;
  const page = await pagePrice(flatId, dates);
  if (page.status !== 200) return `  Квартира ${flatId}, ${sayTrip(dates)}: вместо цены страница получила ${answer(page)}.`;
  if (page.body.price === right.price) return null;
  return `  Квартира ${flatId}, ${sayTrip(dates)} (${terms(flat, right.nights)}). На странице ${rub(page.body.price)}, а должно быть ${rub(right.price)}.`;
}

export default {
  title: "Одна поездка, три цены",
  tasks: [
    {
      file: "prices/trip-price.ts",
      async probe() {
        // Цены ночей, на которых видно, округляли каждую ночь или только сумму.
        await query("UPDATE flats SET night_price = CASE id WHEN 8 THEN 4324 ELSE 5777 END WHERE id IN (8, 41)");
        const cases = [
          [7, trip("2032-02-02", 3)], [7, trip("2032-02-06", 3)], [7, trip("2032-02-02", 6)], [7, trip("2032-02-02", 7)], [7, trip("2032-02-06", 8)],
          [40, trip("2032-02-02", 7)], [8, trip("2032-02-06", 3)], [41, trip("2032-02-05", 9)],
        ];
        for (const [flatId, dates] of [...cases, ...manyTrips.map((dates, n) => [[7, 8, 40, 41][n % 4], dates])]) {
          const problem = await wrongPage(flatId, dates);
          if (problem) return [problem];
        }
        await query("UPDATE tenants SET week_discount = 25 WHERE id = 1");
        const changed = await wrongPage(7, trip("2032-03-01", 7));
        return [changed && `  «Ключ» поменял свою скидку на 25 %, и это видно в таблице tenants. ${changed.trim()}`];
      },
      right: [
        // Сначала считает ночи по кучкам.
        `export const tripPrice = (trip: Trip, terms: Terms): number => {
  const nights = nightsOf(trip);
  const weekend = nights.filter(isWeekend).length;
  const sum = (nights.length - weekend) * terms.nightPrice + weekend * Math.round(terms.nightPrice * 1.1);
  return nights.length >= 7 ? Math.round(sum - sum * terms.weekDiscount / 100) : sum;
};`,
      ],
      wrong: [
        // Скидка с восьмой ночи.
        swap(["length < 7", "length <= 7"]),
        // Скидка и на шесть.
        swap(["length < 7", "length < 6"]),
        // Дороже все ночи.
        swap(["isWeekend(night)", "nightsOf(trip).some(isWeekend)"]),
        // Скидка дана только на обычные ночи.
        swap(["    sum += isWeekend(night)\n      ? Math.round(terms.nightPrice * 1.1)\n      : terms.nightPrice;", "    sum += isWeekend(night)\n      ? Math.round(terms.nightPrice * 1.1) / (nightsOf(trip).length < 7 ? 1 : (100 - terms.weekDiscount) / 100)\n      : terms.nightPrice;"]),
        // Процент вписан в код.
        swap(["100 - terms.weekDiscount", "90"]),
        // Процент выбирают по квартире.
        swap(["100 - terms.weekDiscount", "terms.weekDiscount > 10 ? 85 : 90"]),
        // Округлена только сумма.
        swap(["Math.round(terms.nightPrice * 1.1)", "terms.nightPrice * 1.1"], ["return sum;", "return Math.round(sum);"]),
        // Округлила вниз.
        swap(["Math.round(terms.nightPrice * 1.1)", "Math.floor(terms.nightPrice * 1.1)"]),
        // Функция есть, а страница считает по-старому.
        swap(["return { price: tripPrice(trip, flat) };", "return { price: Math.round(nightsOf(trip).length * flat.nightPrice) };"]),
      ],
    },
    {
      file: "bookings/create.ts",
      async probe() {
        const cases = [[7, trip("2032-02-02", 3)], [7, trip("2032-02-06", 3)], [40, trip("2032-02-02", 6)], ...manyTrips.slice(2, 26).map((dates, n) => [[7, 40, 12, 50][n % 4], dates])];
        for (const [flatId, dates] of cases) {
          const flat = await flatOf(flatId);
          const { price, nights, exact } = rightPrice(dates, flat);
          if (!exact) continue;
          const where = `  Квартира ${flatId}, ${sayTrip(dates)} (${terms(flat, nights)}).`;
          const page = await pagePrice(flatId, dates);
          const made = await book(flatId, dates, {}, { price: 1, weekDiscount: 99, nightPrice: 1 });
          if (!ok(made)) return [`${where} Бронь не оформилась: ${answer(made)}.`];
          if (made.body.price === 1) return ["  Запрос на бронь прислал свою цену, один рубль, и сервер её взял. Цену считает сервер."];
          if (made.body.price !== page.body.price) return [`${where} Страница обещала ${rub(page.body.price)}, а бронь оформили за ${rub(made.body.price)}.`];
          if (made.body.price !== price) return [`${where} И страница, и бронь называют ${rub(made.body.price)}, а должно быть ${rub(price)}.`];
          const row = await bookingRow(made.body.id);
          const paid = (await money(made.body.id)).guest;
          if (row.price !== price || paid !== price) return [`${where} Ответ верный, ${rub(price)}, но в брони записано ${rub(row.price)}, а в деньгах — ${rub(paid)}.`];
          if (row.night_price !== flat.nightPrice || row.week_discount !== flat.weekDiscount) return [`${where} Бронь должна помнить условия квартиры: цену ночи ${rub(flat.nightPrice)} и скидку ${flat.weekDiscount} %. Записано ${rub(row.night_price)} и ${row.week_discount} %.`];
        }
        return [];
      },
      right: [
        swap(["const price = tripPrice(trip, flat);", "const { nightPrice, weekDiscount } = flat;\n    const price = tripPrice({ checkIn, checkOut }, { weekDiscount, nightPrice });"]),
      ],
      wrong: [
        // Надбавку дописали, скидку забыли.
        swap(["tripPrice(trip, flat)", "tripPrice(trip, { ...flat, weekDiscount: 0 })"]),
        // Скидку оставили чужую.
        swap(["tripPrice(trip, flat)", "tripPrice(trip, { ...flat, weekDiscount: 10 })"]),
        // Цену прислал браузер.
        swap(["checkIn, checkOut }: NewBooking)", "checkIn, checkOut, ...rest }: NewBooking)"], ["tripPrice(trip, flat)", "(rest as { price?: number }).price ?? tripPrice(trip, flat)"]),
        // Условия квартиры в бронь не записали.
        swap(["...flat, ...trip,", "...flat, nightPrice: price, ...trip,"]),
      ],
    },
    {
      file: "bookings/move.ts",
      async probe() {
        const dates = trip("2032-02-06", 7);
        for (const [flatId, tenantId] of [[7, 1], [40, 2]]) {
          const bought = await flatOf(flatId);
          const made = await book(flatId, dates);
          if (!ok(made)) return [`  Бронь не оформилась: ${answer(made)}.`];
          await query("UPDATE tenants SET week_discount = week_discount + 20 WHERE id = $1", [tenantId]);
          await query("UPDATE flats SET night_price = 9000 WHERE id = $1", [flatId]);
          let before = made.body.price;
          for (const next of [trip("2032-03-05", 7), trip("2032-03-05", 3), trip("2032-04-02", 10), trip("2032-04-05", 2)]) {
            const { price, nights } = rightPrice(next, bought);
            const moved = await post(`/bookings/${made.body.id}/move`, next);
            const what = `  Бронь купили, когда ночь стоила ${rub(bought.nightPrice)}, а скидка была ${bought.weekDiscount} %. Потом ночь подорожала до ${rub(9000)}, скидка стала ${bought.weekDiscount + 20} %. Гость переносит бронь ${sayTrip(next)}, ночей ${nights}.`;
            if (!ok(moved)) return [`${what} Пришло ${answer(moved)}.`];
            if (moved.body.price !== price) return [`${what} Новая цена ${rub(moved.body.price)}, а должна быть ${rub(price)}.`];
            const row = await bookingRow(made.body.id);
            if (row.price !== price || row.check_in !== next.checkIn || row.check_out !== next.checkOut) return [`${what} Ответ верный, а в брони записано: ${row.check_in} — ${row.check_out}, ${rub(row.price)}.`];
            const paid = (await money(made.body.id)).guest;
            if (paid !== price) return [`${what} Цена верная, ${rub(price)}, а записи о деньгах в сумме дают ${rub(paid)}. До переноса было ${rub(before)}.`];
            before = price;
          }
        }
        return [];
      },
      right: [
        swap(["tripPrice(trip, booking)", "tripPrice(trip, {\n      nightPrice: booking.nightPrice, weekDiscount: booking.weekDiscount,\n    })"]),
      ],
      wrong: [
        // Сегодняшние условия.
        swap(["tripPrice(trip, booking)", "tripPrice(trip, flat)"]),
        // Цена ночи старая, скидка сегодняшняя.
        swap(["tripPrice(trip, booking)", "tripPrice(trip, { ...booking, weekDiscount: flat.weekDiscount })"]),
        // Скидка старая, цена ночи сегодняшняя.
        swap(["tripPrice(trip, booking)", "tripPrice(trip, { ...booking, nightPrice: flat.nightPrice })"]),
        // Старые даты.
        swap(["tripPrice(trip, booking)", "tripPrice(booking, booking)"]),
      ],
    },
    {
      file: "bookings/receipt.ts",
      async probe() {
        const made = await book(7, trip("2032-02-06", 7));
        if (!ok(made)) return [`  Бронь не оформилась: ${answer(made)}.`];
        const { id, price } = made.body;
        const total = async (when, paid) => {
          const { status, body, error } = await get(`/bookings/${id}/receipt`);
          if (status !== 200) return `  ${when} чек не открылся: ${status || error}.`;
          return body.total !== paid && `  ${when} в чеке ${rub(body.total)}, а заплатили ${rub(paid)}.`;
        };
        const fresh = await total("Сразу после брони", price);
        if (fresh) return [fresh];
        await query("UPDATE flats SET night_price = 9000 WHERE id = 7");
        await query("UPDATE tenants SET week_discount = 30 WHERE id = 1");
        const later = await total("Хозяин поднял цену ночи, «Ключ» поменял скидку, и после этого", price);
        if (later) return [later];
        await query("UPDATE bookings SET price = price - 500 WHERE id = $1", [id]);
        const gift = await total("Поддержка сбросила гостю 500 ₽ за шум у соседей, и после этого", price - 500);
        if (gift) return [gift];
        const moved = await post(`/bookings/${id}/move`, trip("2032-03-01", 2));
        if (!ok(moved)) return [`  Перенос не прошёл: ${answer(moved)}.`];
        return [await total("После переноса на две ночи", moved.body.price)];
      },
      right: [
        // Складывает записи о деньгах.
        swap(["const nights = nightsOf(booking).length;", "const nights = nightsOf(booking).length;\n    const { price: total } = booking;"], ["total: booking.price", "total"]),
      ],
      wrong: [
        // Чек считает заново по сегодняшним условиям.
        swap(["/** Чек по брони. */", "import { tripPrice } from '../prices/index.ts';\n\n/** Чек по брони. */"], ["total: booking.price", "total: tripPrice(booking, flat)"]),
        // По условиям брони — ближе, но скидку поддержки потеряет.
        swap(["/** Чек по брони. */", "import { tripPrice } from '../prices/index.ts';\n\n/** Чек по брони. */"], ["total: booking.price", "total: tripPrice(booking, booking)"]),
        swap(["total: booking.price", "total: nights * booking.nightPrice"]),
      ],
    },
  ],
};
