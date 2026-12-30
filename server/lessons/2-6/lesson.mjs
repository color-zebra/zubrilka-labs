import { answer, bookingRow, newBooking, ok, putBookings, rub, trip, whileFailing } from "../../cli/design.mjs";
import { query, whileLocked } from "../../cli/db.mjs";
import { get, keeper, post } from "../../cli/http.mjs";
import { until } from "../../cli/measure.mjs";
import { swap } from "../swap.mjs";

const KLYUCH = { id: 1, of: "«Ключа»", host: "klyuch.localhost", flat: 7 };
const GAVAN = { id: 2, of: "«Гавани»", host: "gavan.localhost", flat: 40 };
const SITES = [KLYUCH, GAVAN];
const at = (site, headers) => ({ timeout: 10_000, headers: { host: site.host, ...headers } });

const order = (site, id, key, day = "2032-03-01", kind = "transfer") => post(`/bookings/${id}/extras`, { kind, day }, at(site, { "idempotency-key": key }));
const cars = async (id) => (await query("SELECT count(*)::integer AS count FROM extras WHERE booking_id = $1", [id]))[0].count;
const same = (a, b) => JSON.stringify(Object.entries(a ?? {}).sort()) === JSON.stringify(Object.entries(b ?? {}).sort());
/** Ждёт, пока сервер упрётся в запертую таблицу: столько его запросов стоят в очереди. */
const waiting = (count, ms) => until(async () => (await query("SELECT count(*)::integer AS count FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"))[0].count >= count, ms);

export default {
  title: "Три жалобы без подсказок",
  tasks: [
    {
      file: "bookings/answer.ts",
      async probe() {
        const made = await post("/bookings", newBooking(7, trip("2032-04-05", 4)), at(KLYUCH));
        if (!ok(made)) return [`  Бронь не оформилась: ${answer(made)}.`];
        const { id } = made.body;
        const replies = [["Новая бронь", made], ["Страница брони", await get(`/bookings/${id}`, at(KLYUCH))]];
        const before = (await bookingRow(id)).price;
        const moved = await post(`/bookings/${id}/move`, trip("2032-04-12", 3), at(KLYUCH));
        const after = (await bookingRow(id)).price;
        for (const [what, reply, right] of [...replies.map((one) => [...one, before]), ["Перенос", moved, after]]) {
          if (!ok(reply)) return [`  ${what}: сервер ответил ${answer(reply)}.`];
          const { price, total } = reply.body;
          const said = `  ${what}: в базе цена ${rub(right)}.`;
          if (total !== right) return [`${said} Сайт читает поле total, а в ответе там ${total === undefined ? "пусто" : JSON.stringify(total)}.`];
          if (price !== right) return [`${said} Приложение, которое гости поставили весной, читает поле price, а в ответе там ${price === undefined ? "пусто" : JSON.stringify(price)}.`];
        }
        return [];
      },
      right: [],
      wrong: [
        // Вернули старое имя, потеряли новое: теперь пусто на сайте.
        swap(["({ price, total: price })", "({ price })"]),
        // Старое поле — уже строкой.
        swap(["({ price, total: price })", "({ price: `${price} ₽`, total: price })"]),
        // Значения разошлись.
        swap(["({ price, total: price })", "({ price: Math.round(price / 100) * 100 - 1, total: price })"]),
      ],
    },
    {
      file: "extras/order-extra.ts",
      async probe() {
        const [id, next] = await putBookings(7, "2032-03-01", 2);

        // Два одинаковых запроса в один миг: таблица заказов заперта, пока оба не пришли.
        const twins = await whileLocked("extras", async (unlock) => {
          const asked = [order(KLYUCH, id, "olga-1"), order(KLYUCH, id, "olga-1")];
          await waiting(2, 1500);
          await unlock();
          return Promise.all(asked);
        });
        const bad = twins.find((reply) => !ok(reply));
        if (await cars(id) !== 1) return [`  Один и тот же заказ пришёл дважды в один миг, с одним ключом. Машин в базе: ${await cars(id)}, а нужна одна.`];
        if (bad) return [`  Один и тот же заказ пришёл дважды в один миг, с одним ключом. Машина одна, но второй ответ — ${answer(bad)}. Гость увидит ошибку, хотя трансфер заказан.`];
        if (!same(twins[0].body, twins[1].body)) return [`  Один и тот же заказ пришёл дважды, а ответы разные: ${JSON.stringify(twins[0].body)} и ${JSON.stringify(twins[1].body)}.`];

        await keeper("POST /restart");
        await until(async () => (await get("/health", { timeout: 1000 })).status === 200, 15_000);
        const late = await order(KLYUCH, id, "olga-1");
        if (await cars(id) !== 1) return [`  После перезапуска сервера тот же заказ с тем же ключом пришёл ещё раз. Машин в базе стало ${await cars(id)}.`];
        if (!ok(late) || !same(late.body, twins[0].body)) return [`  После перезапуска сервера тот же заказ с тем же ключом пришёл ещё раз. Ответ должен быть прежним, а пришло: ${ok(late) ? JSON.stringify(late.body) : answer(late)}.`];

        const second = await order(KLYUCH, id, "olga-2");
        if (!ok(second) || await cars(id) !== 2) return [`  Гостья заказала вторую такую же машину на тот же день: ключ новый. Сервер ответил ${answer(second)}, машин в базе ${await cars(id)}, а должно быть две.`];

        for (const [what, reply] of [["на другой день", () => order(KLYUCH, id, "olga-1", "2032-03-02")], ["к другой брони", () => order(KLYUCH, next, "olga-1")]]) {
          const other = await reply();
          if (ok(other)) return [`  С ключом первого заказа пришёл другой заказ, ${what}. Сервер ответил, что всё хорошо, а машина не заказана или заказана лишняя. Здесь нужен отказ.`];
          if (other.status >= 500 || other.status === 0) return [`  С ключом первого заказа пришёл другой заказ, ${what}. Нужен внятный отказ, а пришло: ${answer(other)}.`];
          if (await cars(id) !== 2 || await cars(next) !== 0) return [`  С ключом первого заказа пришёл другой заказ, ${what}. Сервер отказал, а машину всё-таки записал.`];
        }

        // Первая попытка сорвалась: ключ не должен остаться занятым.
        const broken = await whileFailing({ table: "extras", event: "INSERT" }, () => order(KLYUCH, next, "olga-3"));
        if (ok(broken)) return ["  База не записала заказ, а сервер ответил, что всё хорошо."];
        const again = await order(KLYUCH, next, "olga-3");
        if (!ok(again) || again.body?.id === undefined || await cars(next) !== 1) return [`  Первая попытка сорвалась: база не записала заказ. Гостья нажала ещё раз, ключ тот же. Сервер ответил ${ok(again) ? JSON.stringify(again.body) : answer(again)}, машин в базе ${await cars(next)}, а нужна одна.`];

        const [alien] = await putBookings(40, "2032-03-01", 1);
        const elsewhere = await order(GAVAN, alien, "olga-1");
        if (!ok(elsewhere) || await cars(alien) !== 1) return [`  На сайте «Гавани» случайно совпал ключ. Её гость заказал трансфер и получил ${answer(elsewhere)}, машин в базе ${await cars(alien)}, а нужна одна.`];
        return [];
      },
      right: [
        // Ответ не хранят, а собирают заново из заказа: номер записали в ключ.
        swap(["return first.answer;", "return { id: first.answer.id, ...order, price: PRICES[order.kind] };"], ["await keys.saveAnswer(key, answer);", "await keys.saveAnswer(key, { id });"]),
      ],
      wrong: [
        // Ключи помнит сам сервер, в памяти.
        swap(["  const trips = await", "  const memory = ((globalThis as any).seen ??= new Map<string, Promise<any>>());\n  const mark = JSON.stringify([current().tenant.id, key]);\n  const old = memory.get(mark);\n  if (old) return old;\n  const work = this.order(bookingId, order);\n  memory.set(mark, work);\n  return work;\n}\n\nprivate async order(bookingId: number, order: Order) {\n  const key = `${Math.random()}`;\n  const trips = await"]),
        // Сначала посмотрели, есть ли ключ, а записали потом.
        swap(["    if (!(await keys.take(key, request))) {\n      const first = (await keys.find(key))!;\n", "    const first = await keys.find(key);\n    if (first) {\n"], ["    await keys.saveAnswer(key, answer);\n", "    await keys.take(key, request);\n    await keys.saveAnswer(key, answer);\n"]),
        // Ключа нет, а есть «такой заказ уже был».
        swap(["    if (!(await keys.take(key, request))) {", "    const { rows } = await tx.query('SELECT id FROM extras WHERE booking_id = $1 AND kind = $2 AND day = $3', [bookingId, order.kind, order.day]);\n    if (rows[0]) return { id: rows[0].id, ...order, price: PRICES[order.kind] };\n    if (!(await keys.take(key, request))) {"]),
        // Второму отказали.
        swap(["      const first = (await keys.find(key))!;\n", "      const first = { request: {}, answer: null };\n"]),
        // Другой заказ под тем же ключом получает чужой ответ.
        swap(["      if (!isDeepStrictEqual(first.request, request)) {\n        throw new RuleError('key_reused', 'С этим ключом уже заказали другое');\n      }\n", ""]),
        // Ключ записали отдельной транзакцией: сорвётся заказ — ключ останется занятым.
        swap(["if (!(await keys.take(key, request))) {", "if (!(await transaction((own) => new KeysTable(own, current().tenant.id).take(key, request)))) {"]),
      ],
    },
    {
      file: "search/search.controller.ts",
      async probe() {
        const cities = ["Сочи", "Казань"];
        const page = (site, city, timeout = 10_000) => get(`/flats?city=${city}`, { ...at(site), timeout });
        const right = async (site, city) => (await query("SELECT id FROM flats WHERE tenant_id = $1 AND city = $2 ORDER BY id", [site.id, city])).map(({ id }) => id).join();
        for (const round of ["", "Ищут второй раз. "]) {
          for (const city of cities) {
            for (const site of SITES) {
              const found = await page(site, city);
              if (!ok(found)) return [`  ${round}Поиск по городу ${city} на сайте ${site.of} не ответил: ${answer(found)}.`];
              const ids = found.body.map(({ id }) => id).join();
              const wanted = await right(site, city);
              if (ids !== wanted) {
                const alien = SITES.find((one) => one !== site);
                return [`  ${round}На сайте ${site.of} ищут город ${city}. ${ids === (await right(alien, city)) ? `Пришли квартиры ${alien.of}` : "Пришло не то"}: ${ids || "пусто"}. Должны быть: ${wanted}.`];
              }
            }
          }
        }
        // Таблица квартир заперта: ответит только тот, кто помнит готовое.
        return whileLocked("flats", async (unlock) => {
          const asked = SITES.map((site) => page(site, "Сочи", 3000));
          const replies = await Promise.all(asked);
          await unlock();
          return replies.map((reply, i) => !ok(reply) && `  Квартиры теперь верные. Но повторный поиск на сайте ${SITES[i].of} снова идёт в базу, а раньше ответ был готов. Кэш нужен: поиск — самая частая страница.`);
        });
      },
      right: [
        // Ключ собрали иначе.
        swap(["`${current().tenant.id}:${city}`", "JSON.stringify({ city, tenant: current().tenant.id })"]),
      ],
      wrong: [
        // Кэш выключили.
        swap(["return remember(`${current().tenant.id}:${city}`, () => this.find(city));", "return this.find(city);"]),
        // Кэш заводится заново на каждый запрос.
        swap(["`${current().tenant.id}:${city}`", "`${current().tenant.id}:${city}:${Date.now()}`"]),
        // В ключе заказчик, но пропал город.
        swap(["`${current().tenant.id}:${city}`", "`${current().tenant.id}`"]),
        // Кэш остался только у «Ключа».
        swap(["return remember(", "if (current().tenant.id !== 1) return this.find(city);\n  return remember("]),
      ],
    },
  ],
};
