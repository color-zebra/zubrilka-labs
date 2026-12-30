import { answer, book, bookingRow, flatOf, money, ok, putBookings, rightPrice, rub, sayTrip, trip, whileFailing } from "../../cli/design.mjs";
import { query, whileLocked, withDb } from "../../cli/db.mjs";
import { get, keeper, neighbors, post, setNeighbor } from "../../cli/http.mjs";
import { limit, until } from "../../cli/measure.mjs";
import { swap } from "../swap.mjs";

const OLD = trip("2032-02-06", 7);
const NEW = trip("2032-03-05", 3);
const move = (id, dates, options) => post(`/bookings/${id}/move`, dates, { timeout: 8000, ...options });
const letters = async () => (await neighbors("state")).letters;
const letterFor = async (id, dates) => (await letters()).some(({ text }) => text?.includes(`${id}`) && text.includes(dates.checkIn));

/** Исполнитель отправил всё, что ему записали. Ждать письмо раньше бессмысленно: оно ещё в очереди. */
const noJobs = async () => (await query("SELECT count(*)::integer AS count FROM jobs WHERE NOT done"))[0].count === 0;

/** Где обрывать: слова для человека и место в базе. */
const BREAKS = [
  ["Новые даты не записались в бронь", { table: "bookings", event: "UPDATE" }],
  ["Доплата гостя не записалась", { table: "money_entries", event: "INSERT", when: "NEW.who = 'guest'" }],
  ["Доля хозяина не записалась", { table: "money_entries", event: "INSERT", when: "NEW.who = 'host'" }],
  ["База отказала в самом конце, при фиксации транзакции", { table: "bookings", event: "UPDATE", deferred: true }],
];

/** Перенос не состоялся: у брони прежние даты, и деньги равны цене. Иначе — замечание. */
async function halfDone(id, price, what) {
  const row = await bookingRow(id);
  const paid = await money(id);
  if (row.check_in === OLD.checkIn && row.price === price && paid.guest === price && paid.host === Math.round(price * 0.9)) return null;
  return `  ${what}, и сервер ответил ошибкой. А в базе осталась половина: бронь ${sayTrip({ checkIn: row.check_in, checkOut: row.check_out })} за ${rub(row.price)}, по записям гость заплатил ${rub(paid.guest)}, хозяину начислено ${rub(paid.host)}. До переноса было ${rub(price)} и ${rub(Math.round(price * 0.9))}. Значит, не всё записано одной транзакцией.`;
}

/**
 * Запросы, которые застают друг друга: первый не успеет закончить раньше, чем придёт последний. Брони придерживаем, пока за ними не соберутся все, кому хватило соединений, и отпускаем разом. Дольше
 * полутора секунд не держим: на соединение из пула ждут только три.
 */
const atOnce = (asks) =>
  whileLocked("bookings", async (unlock) => {
    const answers = Promise.all(asks.map((ask) => ask()));
    let [before, same] = [0, 0];
    for (let n = 0; n < 15 && same < 4; n += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      const waiting = (await query("SELECT count(*)::integer AS count FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"))[0].count;
      same = waiting > 0 && waiting === before ? same + 1 : 0;
      before = waiting;
    }
    await unlock();
    return answers;
  });

export default {
  title: "Два модуля, одна транзакция",
  tasks: [
    {
      file: "bookings/move.ts",
      async probe() {
        const made = await book(7, OLD);
        if (!ok(made)) return [`  Бронь не оформилась: ${answer(made)}.`];
        const { id, price } = made.body;
        for (const [what, place] of BREAKS) {
          const moved = await whileFailing(place, () => move(id, NEW));
          if (ok(moved)) return [`  ${what}, а сервер ответил, что перенос состоялся.`];
          if (moved.status === 0) return [`  ${what}, и сервер замолчал: ответа не было 8 секунд.`];
          const half = await halfDone(id, price, what);
          if (half) return [half];
        }
        const good = await move(id, NEW);
        if (!ok(good)) return [`  Обрывы сервер пережил, а обычный перенос не прошёл: ${answer(good)}.`];
        const right = rightPrice(NEW, await flatOf(7)).price;
        const paid = await money(id);
        const row = await bookingRow(id);
        if (row.check_in !== NEW.checkIn || row.price !== right) return [`  Перенос прошёл, а в брони ${sayTrip({ checkIn: row.check_in, checkOut: row.check_out })} за ${rub(row.price)}. Должно быть ${rub(right)}.`];
        return [
          paid.guest !== right && `  После переноса цена брони ${rub(right)}, а по записям гость заплатил ${rub(paid.guest)}.`,
          Math.abs(paid.host - right * 0.9) > 2 && `  После переноса хозяину причитается ${rub(Math.round(right * 0.9))}, а начислено ${rub(paid.host)}.`,
        ];
      },
      right: [
        // Деньги раньше дат: внутри одной транзакции порядок неважен.
        (solution) => {
          const line = "    await bookings.setTrip(id, trip, price);\n";
          return solution.replace(line, "").replace("    await sendLetter({", `${line}    await sendLetter({`);
        },
      ],
      wrong: [
        // Внутри транзакции, но у денег своя.
        swap(["this.balance.add(tx, {", "this.balance.record({"]),
        // Деньги первыми, отдельно от дат.
        (solution) => solution.replace("await bookings.setTrip(id, trip, price);\n    await this.balance.add(tx, {", "await this.balance.record({").replace("    await sendLetter({", "    await bookings.setTrip(id, trip, price);\n    await sendLetter({"),
        // Ошибку денег проглотили: бронь переносится без них.
        swap(["amount: price - booking.price, reason: 'move',\n    });", "amount: price - booking.price, reason: 'move',\n    }).catch(() => {});"]),
        // Половины нет, но и доплаты тоже.
        swap(["amount: price - booking.price", "amount: price"]),
      ],
    },
    {
      file: "bookings/cancel.ts",
      async probe() {
        const closed = (await query("SELECT id FROM bookings WHERE flat_id = 20 AND check_in > '2031-11-24' AND status <> 'cancelled'")).map(({ id }) => id);
        const visits = [];
        let going = true;
        const visitor = (async () => {
          while (going) {
            visits.push(await get("/flats/21", { timeout: 8000 }));
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
        })();
        const whole = await post("/flats/20/close", {}, { timeout: 20_000 });
        const left = (ids) => query("SELECT count(*)::integer AS count FROM bookings WHERE id = ANY($1) AND status <> 'cancelled'", [ids]).then((rows) => rows[0].count);
        const alive = await left(closed);
        going = false;
        await visitor;
        if (!ok(whole) || alive > 0) return [`  Хозяин закрыл квартиру 20, отменить надо ${closed.length} брони разом. Сервер ответил ${answer(whole)} через ${(whole.ms / 1000).toFixed(1)} с, неотменённых осталось ${alive}.`];
        const slow = visits.find(({ status, ms }) => status !== 200 || ms > limit(1500));
        if (slow) return [`  Все ${closed.length} брони отменены. Но пока шла отмена, страница другой квартиры ${slow.status === 200 ? `открывалась ${slow.ms} мс` : `не открылась: ${answer(slow)}`}.`];

        const many = [];
        for (const [flatId, count] of [[8, 25], [40, 25]]) many.push(...(await putBookings(flatId, "2032-03-01", count)));
        const answers = await atOnce(many.map((id) => () => post(`/bookings/${id}/cancel`, {}, { timeout: 20_000 })));
        const bad = answers.filter((one) => !ok(one));
        if (bad.length > 0) return [`  Закрытие квартиры прошло. А когда сразу 50 гостей отменили свои брони, не прошло отмен: ${bad.length}. Первая ответила ${answer(bad[0])} через ${(bad[0].ms / 1000).toFixed(1)} с.`];
        const paid = await query("SELECT booking_id, sum(amount)::integer AS sum FROM money_entries WHERE booking_id = ANY($1) AND who = 'guest' GROUP BY booking_id HAVING sum(amount) <> 0", [[...closed, ...many]]);
        return [paid.length > 0 && `  Брони отменены, а деньги вернули не всем: за бронью ${paid[0].booking_id} по-прежнему числится ${rub(paid[0].sum)}.`];
      },
      right: [
        // Квартиру узнают до транзакции: в любую минуту занято одно соединение.
        `async run(id: number, by: 'guest' | 'host') {
  const found = await transaction((tx) => new BookingsTable(tx).find(id));
  if (!found) throw new NotFoundException('Такой брони нет');
  const flat = (await findFlat(found.flatId))!;
  return transaction(async (tx) => {
    const bookings = new BookingsTable(tx);
    const booking = (await bookings.lock(id))!;
    if (booking.status === 'cancelled') throw new RuleError('booking_cancelled', 'Бронь уже отменена');
    const decision = settle(booking, { on: TODAY, by });
    if (decision.kind === 'support') throw new RuleError('cancel_too_late', 'Отменить на сайте уже нельзя');
    await bookings.setCancelled(id);
    await this.balance.add(tx, { bookingId: id, tenantId: booking.tenantId, hostId: flat.hostId, amount: -decision.guest, reason: 'cancel' });
    return { id, refund: decision.guest };
  });
}

import { findFlat } from '../flats/index.ts';`,
      ],
      wrong: [
        // Пул побольше: 24 пройдут, 50 — нет.
        `import { findFlat } from '../flats/index.ts';

async run(id: number, by: 'guest' | 'host') {
  return transaction(async (tx) => {
    const bookings = new BookingsTable(tx);
    const booking = await bookings.lock(id);
    if (!booking) throw new NotFoundException('Такой брони нет');
    const flat = (await findFlat(booking.flatId))!;
    const decision = settle(booking, { on: TODAY, by });
    const refund = decision.kind === 'split' ? decision.guest : 0;
    await bookings.setCancelled(id);
    await this.balance.add(tx, { bookingId: id, tenantId: booking.tenantId, hostId: flat.hostId, amount: -refund, reason: 'cancel' });
    return { id, refund };
  });
}

// db/db.ts
const pool = new pg.Pool({
  user: 'klyuch_owner',
  max: 49,
  connectionTimeoutMillis: 3000,
});`,
        // Закрытие по одной — а пятьдесят гостей всё равно придут разом.
        `import { findFlat } from '../flats/index.ts';

async run(id: number, by: 'guest' | 'host') {
  return transaction(async (tx) => {
    const bookings = new BookingsTable(tx);
    const booking = await bookings.lock(id);
    if (!booking) throw new NotFoundException('Такой брони нет');
    const flat = (await findFlat(booking.flatId))!;
    const decision = settle(booking, { on: TODAY, by });
    const refund = decision.kind === 'split' ? decision.guest : 0;
    await bookings.setCancelled(id);
    await this.balance.add(tx, { bookingId: id, tenantId: booking.tenantId, hostId: flat.hostId, amount: -refund, reason: 'cancel' });
    return { id, refund };
  });
}

// bookings/close.ts
async run(flatId: number) {
  const bookings = await transaction((tx) => new BookingsTable(tx).upcoming(flatId, TODAY));
  for (const { id } of bookings) await this.cancelBooking.run(id, 'host');
  return { cancelled: bookings.length };
}`,
        // Соединение одно, но деньги пишет вторая транзакция.
        swap(["this.balance.add(tx, {", "this.balance.record({"]),
        // Кто не успел — «попробуйте позже».
        `import { findFlat } from '../flats/index.ts';

async run(id: number, by: 'guest' | 'host') {
  return transaction(async (tx) => {
    const bookings = new BookingsTable(tx);
    const booking = await bookings.lock(id);
    if (!booking) throw new NotFoundException('Такой брони нет');
    const flat = await findFlat(booking.flatId).catch(() => null);
    if (!flat) throw new RuleError('try_later', 'Попробуйте позже');
    const decision = settle(booking, { on: TODAY, by });
    const refund = decision.kind === 'split' ? decision.guest : 0;
    await bookings.setCancelled(id);
    await this.balance.add(tx, { bookingId: id, tenantId: booking.tenantId, hostId: flat.hostId, amount: -refund, reason: 'cancel' });
    return { id, refund };
  });
}`,
      ],
    },
    {
      file: "bookings/move.ts",
      async probe() {
        const made = await book(7, OLD);
        if (!ok(made)) return [`  Бронь не оформилась: ${answer(made)}.`];
        const { id } = made.body;
        for (const [what, place, when] of [
          ["База не смогла зафиксировать перенос", { table: "bookings", event: "UPDATE", deferred: true }, "а письмо «бронь перенесена» гостю ушло"],
          ["Деньги за перенос не записались", { table: "money_entries", event: "INSERT" }, "а письмо «бронь перенесена» гостю ушло"],
        ]) {
          await whileFailing(place, () => move(id, NEW));
          await until(noJobs, 6000);
          if (await until(() => letterFor(id, NEW), 1200)) return [`  ${what}, перенос отменился, ${when}.`];
        }
        // Задание не записалось — значит, гость не узнает о переносе. Такого переноса быть не должно.
        const mute = await whileFailing({ table: "jobs", event: "INSERT" }, () => move(id, NEW));
        if (ok(mute) || (await bookingRow(id)).check_in !== OLD.checkIn) {
          const came = await until(() => letterFor(id, NEW), 1200);
          return [came
            ? "  Письмо о переносе ушло, хотя задание о нём записать не удалось: сервер отправил его сам. Сейчас почта работала, а если замолчит — письмо пропадёт."
            : "  Задание «отправить письмо» записать не удалось, а бронь всё равно перенеслась. Гость о новых датах не узнает никогда."];
        }

        await setNeighbor("mail", { mode: "молчит" });
        const quick = await move(id, NEW);
        if (!ok(quick) || quick.ms > limit(1000)) return [`  Почта молчит. Гость переносит бронь и получает ${answer(quick)} через ${quick.ms} мс. Ждать почту он не должен.`];
        await keeper("POST /restart");
        if (!(await until(async () => (await get("/health", { timeout: 1000 })).status === 200, 15_000))) return ["  Сервер убили, пока почта молчала, и обратно он не поднялся."];
        await setNeighbor("mail", { mode: "отвечает" });
        if (!(await until(() => letterFor(id, NEW), 8000))) return ["  Почта молчала, сервер в это время убили и запустили снова. Почта ожила, а письма о переносе нет и через восемь секунд."];
        return [];
      },
      right: [],
      wrong: [
        // Ошибку записи проглотили.
        swap(["checkOut}`,\n    });", "checkOut}`,\n    }).catch(() => {});"]),
        // После транзакции, без записи.
        (solution) => solution
          .replace("import { addJob }", "import { sendLetter }")
          .replace("  return transaction(async (tx) => {", "  let to = '';\n  const moved = await transaction(async (tx) => {")
          .replace(/    await addJob\(tx, 'mail', \{[\s\S]*?\n    \}\);\n/, "    to = booking.guestEmail;\n")
          .replace(/  \}\);\n\}\s*$/, "  });\n  sendLetter({ to, text: `Бронь ${id} перенесена: ${trip.checkIn} — ${trip.checkOut}` }).catch(() => {});\n  return moved;\n}"),
        // Задание есть, но в своей транзакции, раньше фиксации.
        swap(["addJob(tx, 'mail', {", "transaction((own) => addJob(own, 'mail', {"], ["checkOut}`,\n    });", "checkOut}`,\n    }));"]),
        // Задание пишут после транзакции.
        (solution) => solution
          .replace("  return transaction(async (tx) => {", "  let to = '';\n  const moved = await transaction(async (tx) => {")
          .replace(/    await addJob\(tx, 'mail', \{[\s\S]*?\n    \}\);\n/, "    to = booking.guestEmail;\n")
          .replace(/  \}\);\n\}\s*$/, "  });\n  await transaction((tx) => addJob(tx, 'mail', { to, text: `Бронь ${id} перенесена: ${trip.checkIn} — ${trip.checkOut}` }));\n  return moved;\n}"),
        // И задание, и письмо сразу.
        swap(["    await addJob(tx, 'mail', {", "    sendLetter({ to: booking.guestEmail, text: `Бронь ${id} перенесена: ${trip.checkIn}` }).catch(() => {});\n    await addJob(tx, 'mail', {"], ["import { addJob }", "import { addJob, sendLetter }"]),
      ],
    },
    {
      file: "bookings/move.ts",
      async probe() {
        for (const [start, first, second] of [
          [trip("2032-05-10", 4), trip("2032-03-05", 3), trip("2032-04-02", 10)],
          [trip("2032-06-10", 4), trip("2032-07-02", 9), trip("2032-08-05", 2)],
        ]) {
          const made = await book(7, start);
          if (!ok(made)) return [`  Бронь не оформилась: ${answer(made)}.`];
          const { id, price } = made.body;
          const answers = await withDb(async (db) => {
            await db.query("BEGIN");
            await db.query("SELECT 1 FROM flats WHERE id = 7 FOR UPDATE");
            await db.query("SELECT 1 FROM bookings WHERE id = $1 FOR UPDATE", [id]);
            const moves = [first, second].map((dates) => move(id, dates, { timeout: 15_000 }));
            await until(async () => (await query("SELECT count(*)::integer AS count FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"))[0].count >= 2, 3000);
            await db.query("COMMIT");
            return Promise.all(moves);
          });
          const bad = answers.find((one) => !ok(one));
          if (bad) return [`  Двое переносят одну бронь в один миг, на разные свободные даты. Один из них получил ${answer(bad)}. Должны пройти оба, по очереди.`];
          const row = await bookingRow(id);
          const right = rightPrice({ checkIn: row.check_in, checkOut: row.check_out }, await flatOf(7)).price;
          const paid = await money(id);
          if (row.price !== right || paid.guest !== right) return [`  Бронь стоила ${rub(price)}. Двое перенесли её в один миг, осталась она ${sayTrip({ checkIn: row.check_in, checkOut: row.check_out })}, и это ${rub(right)}. А записи о деньгах в сумме дают ${rub(paid.guest)}.`];
        }

        // Один отменяет, другой переносит. Отмена встала в очередь к брони первой.
        const made = await book(7, trip("2032-09-10", 4));
        if (!ok(made)) return [`  Бронь не оформилась: ${answer(made)}.`];
        const { id } = made.body;
        const queued = (count) => until(async () => (await query("SELECT count(*)::integer AS count FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"))[0].count >= count, 3000);
        const [cancelled, moved] = await withDb(async (db) => {
          await db.query("BEGIN");
          await db.query("SELECT 1 FROM bookings WHERE id = $1 FOR UPDATE", [id]);
          const first = post(`/bookings/${id}/cancel`, {}, { timeout: 15_000 });
          await queued(1);
          const second = move(id, trip("2032-10-05", 5), { timeout: 15_000 });
          await queued(2);
          await db.query("COMMIT");
          return Promise.all([first, second]);
        });
        const left = (await money(id)).guest;
        if (ok(cancelled) && (ok(moved) || left !== 0)) return [`  Один человек отменил бронь, а другой в тот же миг её перенёс. Отмена прошла первой, но перенос этого не заметил и ответил ${answer(moved)}. Бронь отменена, а по записям гость за неё ещё платит ${rub(left)}. Статус надо читать, когда бронь уже заперта.`];
        return [];
      },
      right: [
        // Сначала заперли квартиру, потом бронь, и прочли её заново.
        (solution) => solution
          .replace("const booking = await bookings.lock(id);", "const early = await bookings.find(id);\n    if (!early) throw new NotFoundException('Такой брони нет');\n    const flat = (await new FlatsTable(tx).lock(early.flatId))!;\n    const booking = (await bookings.lock(id))!;")
          .replace("    const flat = (await new FlatsTable(tx).lock(booking.flatId))!;\n", ""),
      ],
      wrong: [
        // Прочли заново под замком квартиры, а отмена квартиру не запирает.
        (solution) => solution
          .replace("const booking = await bookings.lock(id);", "const early = await bookings.find(id);\n    if (!early) throw new NotFoundException('Такой брони нет');\n    const flat = (await new FlatsTable(tx).lock(early.flatId))!;\n    const booking = (await bookings.find(id))!;")
          .replace("    const flat = (await new FlatsTable(tx).lock(booking.flatId))!;\n", ""),
        // Цену прочли под замком, а статус — до него.
        swap(["const booking = await bookings.lock(id);", "const booking = await bookings.find(id);"], ["    const price = tripPrice(trip, booking);", "    const now = (await bookings.lock(id))!;\n    const price = tripPrice(trip, booking);"], ["price - booking.price", "price - now.price"]),
        // Заперли, а цену взяли из того, что прочитали раньше.
        swap(["const booking = await bookings.lock(id);", "const booking = await bookings.find(id);\n    await bookings.lock(id);"]),
        // Заперли в самом конце.
        swap(["const booking = await bookings.lock(id);", "const booking = await bookings.find(id);"], ["    await bookings.setTrip(", "    await bookings.lock(id);\n    await bookings.setTrip("]),
        // Второму отказали.
        swap(["const booking = await bookings.lock(id);", "const booking = await bookings.find(id);"], ["    await bookings.setTrip(", "    if ((await bookings.lock(id))!.price !== booking.price) throw new RuleError('busy', 'Бронь уже меняют');\n    await bookings.setTrip("]),
      ],
    },
  ],
};
