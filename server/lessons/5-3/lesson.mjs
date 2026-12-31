import { connect, query } from "../../cli/db.mjs";
import { post } from "../../cli/http.mjs";
import { until } from "../../cli/measure.mjs";
import {
  age, as, book, BOOKING, bookingOf, bookingTurns, casesOf, goPay, lettersTo, money, ok, PAYMENT, paymentOf, pressPay, putWaiting, refundsOf, said, service, serviceBook, settle,
} from "../../cli/shop.mjs";
import { sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

/** Сколько раз сервер спрашивал сервис об этом платеже. */
const asked = async (id) => (await serviceBook()).calls.filter(({ what, order }) => what === "GET payments" && order === id).length;
const ids = (list) => list.map(({ booking }) => booking.id);

/** Бронь сняли, даты свободны или уже у другого, а деньги пришли. */
async function late(guest, flat) {
  const payment = await goPay(guest, flat);
  await query("UPDATE bookings SET status = 'cancelled' WHERE id = $1", [payment.booking.id]);
  return payment;
}
/** Другой гость бронирует те же ночи. */
const takeOver = (guest, { booking }) => book(guest, booking.flat_id, { day: booking.day, nights: booking.nights });

const HONEST = "2033-05-14";
const BAD = "2033-05-15";
/** Платёж в обеих книгах. ours и theirs — что поменять в нашей и в их книге; null — там его нет. */
async function twoBooks(row, at, { ours = {}, theirs = {} } = {}) {
  const amount = row.booking.total;
  if (ours) {
    const { status = "succeeded", amount: mine = amount } = ours;
    await query("UPDATE payments SET status = $2, amount = $3, paid_at = $4 WHERE id = $1", [row.id, status, mine, status === "succeeded" ? at : null]);
    if (status === "succeeded") await query("UPDATE bookings SET status = 'confirmed' WHERE id = $1", [row.booking.id]);
  }
  if (theirs) await service("put", { id: row.serviceId, order: row.id, amount: `${(theirs.amount ?? amount) / 100}.00`, status: "succeeded", at: Date.parse(at) });
}
const checksOf = (day) => query("SELECT payments, differences FROM checks WHERE day = $1 ORDER BY id", [day]);

export default {
  title: "Сервис молчит",
  tasks: [
    {
      file: "rounds/ask-waiting.ts",
      async probe() {
        // Фильтр съедает все сообщения: сервер узнаёт об оплатах, только если спросит сам.
        await service("set", { mode: "молчит" });
        const fresh = await goPay(1, 1);
        const paid = [];
        for (const guest of [2, 3, 4, 5]) paid.push(await goPay(guest, guest));
        const [deaf] = paid.splice(1, 1);
        await service("set", { silentAbout: [deaf.id] });
        for (const one of [...paid, deaf]) await settle(one.serviceId);
        const refused = await goPay(6, 6);
        await settle(refused.serviceId, "failed");
        // Ответ на просьбу завести платёж потерялся: номера сервиса у нас нет.
        await query("UPDATE payments SET service_id = NULL, page = NULL WHERE id = $1", [paid[2].id]);
        await age(5, [...ids(paid), deaf.booking.id, refused.booking.id]);

        const waiting = async () => (await Promise.all(paid.map(({ booking }) => bookingOf(booking.id)))).filter(({ status }) => status !== "confirmed").length;
        if (!(await until(async () => (await waiting()) === 0, 10_000))) {
          const left = await waiting();
          const statuses = await Promise.all(paid.map(async ({ id }) => (await paymentOf(id)).status));
          if (left === paid.length && statuses.every((one) => one === "succeeded")) return ["  Сообщения от сервиса не доходят, гости заплатили пять минут назад. Платежи у нас уже отмечены: «прошёл». А ни одна бронь не подтверждена."];
          if (left === 1 && (await bookingOf(paid[2].booking.id)).status !== "confirmed") return ["  Сообщения от сервиса не доходят, гости заплатили пять минут назад. Не подтверждена одна бронь: когда заводили её платёж, ответ сервиса потерялся, и его номера у нас нет. Сервис об этой оплате знает."];
          return [left === paid.length
            ? "  Сообщения от сервиса не доходят. Гости заплатили, прошло пять минут, а ни одна бронь не подтверждена. Сервис знает об этих деньгах, его надо спросить."
            : `  Сообщения от сервиса не доходят, гости заплатили пять минут назад. Про один платёж сервис на вопрос не отвечает, про остальные отвечает. А неподтверждённых броней, кроме этой, ещё ${left}.`];
        }
        if (!(await until(async () => (await paymentOf(refused.id)).status === "failed", 5000))) return ["  Банк отказал, и сервис на вопрос отвечает: «не прошёл». А у нас платёж всё ещё «ждёт», и страница просит гостя подождать."];
        const { status } = await paymentOf(deaf.id);
        if (status !== "waiting") return [`  Гость заплатил, а сервис на вопрос об этом платеже молчит. Мы записали: «${PAYMENT[status]}». Молчание — это ещё не ответ. Ждали, что платёж останется «${PAYMENT.waiting}».`];
        if (await asked(fresh.id)) return ["  Гостья только что открыла страницу оплаты и ищет телефон, а сервер уже спросил о её платеже. Таких гостей каждую минуту десятки, и все эти вопросы впустую."];
        const before = await asked(paid[0].id);
        await sleep(1500);
        if ((await asked(paid[0].id)) > before) return ["  О платеже уже известно, что он прошёл, а сервер продолжает о нём спрашивать, круг за кругом."];
        await service("set", { silentAbout: [] });
        if (!(await bookingTurns(deaf.booking.id, "confirmed", 6000))) return ["  Сервис не сразу ответил про один платёж. Теперь отвечает, а бронь так и не подтверждена: больше его не спросили."];

        // Прошёл час. Сервис отвечает не спеша: кто снимает бронь, не дождавшись ответа, тот её снимет.
        const quiet = await goPay(10, 10);
        await settle(quiet.serviceId);
        const lazy = await book(7, 7);
        const opened = await goPay(8, 8);
        const [unheard] = await putWaiting(1);
        const lastMinute = await goPay(9, 9);
        await settle(lastMinute.serviceId);
        await service("set", { delay: 1200, silentAbout: [quiet.id] });
        await age(61, [lazy.id, ...ids([opened, unheard, lastMinute, quiet])]);
        const free = async (id, story) => ((await bookingTurns(id, "cancelled", 15_000)) ? null : `  ${story} Прошёл час, а бронь не снята, и эту квартиру никто не может занять.`);
        const kept = (await free(lazy.id, "Гость забронировал и не стал платить."))
          ?? (await free(opened.booking.id, "Гость открыл страницу оплаты и ушёл. Сервис на вопрос отвечает: платёж ждёт."))
          ?? (await free(unheard.booking.id, "Платёж у нас записан, а сервис на вопрос отвечает: о таком не слышал."));
        if (kept) return [kept];
        if (!(await until(async () => (await bookingOf(lastMinute.booking.id)).status !== "waiting", 10_000))) return ["  Гость заплатил на последней минуте часа. Прошло ещё десять секунд, а бронь всё ждёт оплаты."];
        if ((await bookingOf(lastMinute.booking.id)).status !== "confirmed") return ["  Гость заплатил на последней минуте часа, а сообщение не дошло. Бронь сняли, хотя сервис знает о деньгах. Прежде чем снять, спросите его."];
        // Ответа ждут две секунды: пусть и тот, кто спрашивал позже всех, успеет решить.
        await sleep(2500);
        if ((await bookingOf(quiet.booking.id)).status !== "waiting") return ["  Прошёл час. Сервис на вопрос о платеже не ответил, и бронь сняли. А гость заплатил. Не узнали — подождите следующего круга."];
        const early = await bookingOf(fresh.booking.id);
        return [early.status === "waiting" ? null : `  Гостья забронировала несколько секунд назад, а бронь уже ${BOOKING[early.status]}.`];
      },
      right: [
        // Спрашивают обо всех сразу, а не по очереди.
        swap(["  for (const { id } of late) {\n    // Не ответили про один платёж — остальные не виноваты. Про этот спросим в следующий круг.\n    await askAbout(id).catch((error) => console.warn(`Про ${id} не узнали: ${error.message}`));\n  }", "  await Promise.allSettled(late.map(({ id }) => askAbout(id)));"]),
        // «Не слышал» оставляют ждать: через час бронь всё равно снимется.
        swap(["if (!theirs || theirs.status === 'failed')", "if (theirs?.status === 'failed')"]),
      ],
      wrong: [
        // Спрашивают обо всех подряд.
        swap(["findWaitingLonger(ASK_AFTER)", "findWaitingLonger(0)"]),
        // Один неудачный вопрос останавливает круг.
        swap(["await askAbout(id).catch((error) => console.warn(`Про ${id} не узнали: ${error.message}`));", "await askAbout(id);"]),
        // «Не ответил» — значит, не прошёл.
        swap(["const theirs = await paymentService.findByOrder(paymentId);", "const theirs = await paymentService.findByOrder(paymentId).catch(() => undefined);"]),
        // Спрашивают, но бронь снимают по-прежнему.
        swap(["  if (payment) await askAbout(payment.id);\n", ""]),
        // Не ответил — снимаем всё равно.
        swap(["  if (payment) await askAbout(payment.id);\n", "  if (payment) await askAbout(payment.id).catch(() => {});\n"]),
        // Спрашивают только о тех, чей номер у сервиса знают.
        swap(["  for (const { id } of late) {\n", "  for (const { id, service_id } of late) {\n    if (!service_id) continue;\n"]),
        // Платёж отмечают, а бронь забывают.
        swap(["await onPaid(tx, theirs)", "await new PaymentsTable(tx).markSucceeded(paymentId)"]),
        // Снимать перестали вовсе.
        swap(["  await transaction((tx) => new BookingsTable(tx).cancel(bookingId));\n", ""]),
        // Отказа банка не замечают.
        swap(["    if (!theirs || theirs.status === 'failed') await onFailed(tx, { order: paymentId });\n", ""]),
      ],
    },
    {
      file: "payments/late-money.ts",
      async probe() {
        // Честный: оплата вовремя идёт прежней дорогой.
        const honest = await goPay(1, 1);
        await settle(honest.serviceId);
        if (!(await bookingTurns(honest.booking.id, "confirmed"))) return ["  Гостья заплатила вовремя, а бронь через пять секунд так и ждёт оплаты."];

        const refunded = ({ serviceId }, ms = 8000) => until(async () => (await refundsOf(serviceId)).length > 0, ms);
        /** Сообщение об оплате разбирают снова и снова: дело обрывается ошибкой. */
        const stuck = async () => (await query("SELECT 1 FROM payment_events WHERE done = false")).length > 0;
        const wrote = (guest) => until(async () => (await lettersTo(guest)).length > 0, 5000);

        // Даты ещё свободны: бронь возвращается к гостю.
        const lucky = await late(2, 2);
        await settle(lucky.serviceId);
        if (!(await bookingTurns(lucky.booking.id, "confirmed"))) return [`  Бронь сняли, и через минуту пришли деньги, ${money(lucky.booking.total)}. Даты никто не занял. Прошло пять секунд. Бронь «${BOOKING[(await bookingOf(lucky.booking.id)).status]}», а ждали «${BOOKING.confirmed}»: деньги у нас, даты свободны.`];
        if (!(await wrote(2))) return ["  Бронь сняли, деньги пришли, и бронь вернулась к гостю. А ему об этом не написали: он уверен, что опоздал."];
        if ((await refundsOf(lucky.serviceId)).length) return ["  Бронь вернулась к гостю, и деньги за неё тоже: он поедет бесплатно."];

        // Даты заняты другим: возвращаем деньги, один раз, даже если ответ сервиса потерялся.
        const unlucky = await late(3, 3);
        const neighbor = await takeOver(4, unlucky);
        await service("set", { refundPlan: ["поздно"] });
        await settle(unlucky.serviceId);
        if (!(await refunded(unlucky))) return [(await stuck())
          ? `  Гость заплатил ${money(unlucky.booking.total)}, а даты уже заняты другим. Прошло восемь секунд, а сообщение об оплате так и не разобрано: исполнитель каждый раз спотыкается. Обо что — написано в журнале: docker compose logs server.`
          : `  Гость заплатил ${money(unlucky.booking.total)}, а даты уже заняты другим. Прошло восемь секунд, у сервиса ни одного возврата.`];
        const other = await bookingOf(neighbor.id);
        if (other.status !== "waiting") return [`  Гость опоздал с оплатой, а даты забронировал другой. Теперь бронь другого ${BOOKING[other.status]}, хотя он ничего не нарушил.`];
        if (!(await wrote(3))) return [(await stuck())
          ? "  Сервис вернул деньги, но его ответ потерялся. Сервер просит снова, а сервис отказывает: столько уже вернули. Сообщение об оплате так и не разобрано, поэтому и письма гостю нет."
          : "  Даты заняты, деньги гостю вернули и ничего не написали. Он ждёт квартиру и видит на карте непонятный перевод."];

        // Ещё не заняты, но кто-то занимает их в этот самый миг.
        const rival = await late(5, 5);
        const db = await connect();
        try {
          await db.query("BEGIN");
          await db.query("INSERT INTO bookings (flat_id, guest_id, day, nights, total) SELECT flat_id, 6, day, nights, total FROM bookings WHERE id = $1", [rival.booking.id]);
          await settle(rival.serviceId);
          await until(async () => (await query("SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'worker' AND wait_event_type = 'Lock'")).length > 0, 1500, 20);
          await db.query("COMMIT");
        } finally {
          await db.end();
        }
        if (!(await refunded(rival))) return [`  Деньги опоздали, а даты в тот же миг бронировал другой гость и успел первым. Прошло восемь секунд: бронь опоздавшего ${BOOKING[(await bookingOf(rival.booking.id)).status]}, возврата нет.`];

        // За одну бронь заплатили дважды.
        const twice = await goPay(7, 7);
        const [second] = await query("INSERT INTO payments (id, booking_id, amount, service_id) SELECT 'p-' || nextval('payment_numbers'), id, total, 'pay_again' FROM bookings WHERE id = $1 RETURNING id", [twice.booking.id]);
        await service("put", { id: "pay_again", order: second.id, amount: `${twice.booking.total / 100}.00` });
        await settle(twice.serviceId);
        await bookingTurns(twice.booking.id, "confirmed");
        await settle("pay_again");
        if (!(await refunded({ serviceId: "pay_again" }))) return ["  Гость заплатил за одну бронь дважды. Прошло восемь секунд, а вторые деньги не вернулись."];
        const again = await bookingOf(twice.booking.id);
        if (again.status !== "confirmed" || (await refundsOf(twice.serviceId)).length) return ["  Гость заплатил за одну бронь дважды. Вернуть надо только вторые деньги, а бронь оставить."];

        // Бронь снимают в ту же секунду, когда приходят деньги.
        const crowd = [];
        for (const guest of [11, 12, 13, 14, 15]) crowd.push(await goPay(guest, guest));
        await Promise.all([age(61, ids(crowd)), ...crowd.map(({ serviceId }) => settle(serviceId))]);
        for (const { booking, serviceId } of crowd) {
          if (!(await bookingTurns(booking.id, "confirmed", 6000)) || (await refundsOf(serviceId)).length) return ["  Час вышел, и бронь снимали в ту же секунду, когда пришли деньги. Даты свободны, а бронь гостю не досталась."];
        }

        await sleep(1500);
        for (const [one, story] of [[unlucky, "Ответ сервиса на просьбу о возврате потерялся, и сервер попросил снова."], [rival, "Даты достались другому."]]) {
          const refunds = await refundsOf(one.serviceId);
          if (refunds.length !== 1) return [`  ${story} Гость заплатил один раз, а возвратов у сервиса ${refunds.length}.`];
        }
        const many = await lettersTo(3);
        return [many.length > 1 ? `  Гость опоздал с оплатой и получил писем: ${many.length}. Ждали одно.` : null];
      },
      right: [
        // Сначала смотрят, свободны ли даты. Кто-то успел между «посмотрел» и «занял» — база откажет, и сообщение разберут снова.
        swap(["  return attempt(this.tx, async () => {\n    await this.tx.query(\"UPDATE bookings SET status = 'confirmed' WHERE id = $1\", [id]);\n    return true;\n  }).catch((error) => {\n    if (error.code === TAKEN) return false;\n    throw error;\n  });", "  const { rowCount } = await this.tx.query(\n    `UPDATE bookings b SET status = 'confirmed' WHERE id = $1 AND NOT EXISTS (\n       SELECT 1 FROM bookings o WHERE o.flat_id = b.flat_id AND o.id <> b.id AND o.status <> 'cancelled'\n         AND daterange(o.day, o.day + o.nights) && daterange(b.day, b.day + b.nights))`, [id],\n  );\n  return rowCount === 1;"]),
      ],
      wrong: [
        // Возвращают деньги всегда.
        swap(["booking.status === 'cancelled' && await new BookingsTable(tx).revive(booking.id)", "payment.amount < 0"]),
        // Отказа базы не ждали.
        swap(["    if (error.code === TAKEN) return false;\n", ""]),
        // Поймали отказ, но транзакция уже испорчена.
        swap(["return attempt(this.tx, async () => {", "return (async () => {"], ["    return true;\n  }).catch(", "    return true;\n  })().catch("]),
        // Вернули и не написали.
        swap(["  await jobs.add('sorry', { paymentId: payment.id });\n", ""]),
        // Вернули бронь и не написали.
        swap(["return jobs.add('letter', { bookingId: booking.id });", "return;"]),
        // Второй платёж за ту же бронь не заметили.
        swap(["booking.status === 'cancelled' && ", ""]),
        // Просят вернуть прямо здесь и без ключа.
        swap(["  await jobs.add('refund', { paymentId: payment.id });", "  const { paymentService } = await import('../service/index.ts');\n  await paymentService.refund(payment.service_id!, payment.amount);"]),
        // Вернули бронь, но она снова ждёт оплаты.
        swap(["SET status = 'confirmed' WHERE id = $1\"", "SET status = 'waiting' WHERE id = $1\""]),
      ],
    },
    {
      file: "books/compare.ts",
      async probe() {
        const close = async (day) => {
          const reply = await post(`/books/${day}`, {});
          return ok(reply) ? null : `  Сверяем день ${day}, а сервер отвечает ${said(reply)}.`;
        };
        const rows = await putWaiting(12);
        // Честный день. Один платёж прошёл в 22:30 по всемирному времени накануне: в Москве это уже он. Другой, в 23:30, — уже следующий.
        await twoBooks(rows[0], "2033-05-13T22:30:00Z");
        await twoBooks(rows[1], `${HONEST}T09:10:00Z`);
        await twoBooks(rows[2], `${HONEST}T17:45:00Z`);
        await twoBooks(rows[3], `${HONEST}T23:30:00Z`);
        const failed = await close(HONEST);
        if (failed) return [failed];
        const good = await checksOf(HONEST);
        if (!good.length) return ["  Все платежи дня сошлись, а записи о сверке нет. Завтра никто не поймёт: всё сошлось или никто не смотрел."];
        const calm = async (list, story) => {
          for (const one of list) {
            const [found] = await casesOf(one.id);
            if (found) return `  ${story} А у поддержки дело: «${found.reason}».`;
          }
          return null;
        };
        const midnight = await calm([rows[0], rows[3]], "Гость заплатил около полуночи. Сервер живёт по всемирному времени, а сервис считает день по Москве, и там сутки уже сменились. Платёж есть в обеих книгах.");
        if (midnight) return [midnight];
        const quiet = await calm(rows, "День сошёлся до копейки.");
        if (quiet) return [quiet];
        if (good[0].differences !== 0) return [`  В этом дне у обеих сторон одни и те же платежи, а сверка нашла расхождений: ${good[0].differences}. Два платежа прошли около полуночи: день сервис считает по Москве.`];

        // Плохой день: все четыре вида, и две ошибки в сумме гасят друг друга.
        const [, , , fine, lost, more, less, nobody] = rows;
        const ghost = { id: "p-90001", serviceId: "pay_ghost", booking: { total: nobody.booking.total - lost.booking.total } };
        await twoBooks(lost, `${BAD}T10:00:00Z`, { ours: { status: "waiting" } });
        await twoBooks(more, `${BAD}T11:00:00Z`, { theirs: { amount: more.booking.total + 50_000 } });
        await twoBooks(less, `${BAD}T12:00:00Z`, { theirs: { amount: less.booking.total - 50_000 } });
        // Итоги дня сходятся: чего не хватает в отчёте, то добавляют потерянное сообщение и чужой платёж.
        await twoBooks(nobody, `${BAD}T13:00:00Z`, { theirs: null });
        await twoBooks(ghost, `${BAD}T14:00:00Z`, { ours: null });
        const amounts = async () => JSON.stringify(await query("SELECT id, amount, status FROM payments WHERE id = ANY($1) ORDER BY id", [[more, less, nobody].map(({ id }) => id)]));
        const before = await amounts();
        const broken = await close(BAD);
        if (broken) return [broken];
        for (const [one, story] of [
          [more, "Гость заплатил на 500 ₽ больше, чем записано у нас."],
          [less, "Гость заплатил на 500 ₽ меньше, чем записано у нас."],
          [ghost, "В отчёте есть платёж, которого у нас нет: деньги взяли, а за что — неизвестно."],
          [nobody, "У нас платёж прошёл, бронь подтверждена, а в отчёте его нет: денег никто не видел."],
        ]) {
          if (!(await casesOf(one.id)).length) return [`  ${story} Сверка прошла, а у поддержки об этом ни одного дела.`];
        }
        if ((await amounts()) !== before) return ["  Расхождение исчезло: сверка переписала наши платежи так, чтобы сошлось. А деньги от этого не появились."];
        if (!(await bookingTurns(lost.booking.id, "confirmed"))) return ["  Сообщение об оплате потерялось: в отчёте платёж прошёл, а у нас ждёт. Сверка прошла, а бронь не подтверждена. Это расхождение программа может разобрать сама."];
        const extra = await calm([lost, fine], "Платёж есть в обеих книгах, разбирать человеку нечего.");
        if (extra) return [extra];
        const [record] = await checksOf(BAD);
        if (!record) return ["  День сверили, расхождения нашли, а записи о сверке нет."];
        return [record.differences === 5 ? null : `  В этом дне пять расхождений, а в записи о сверке: ${record.differences}.`];
      },
      right: [
        // Два запроса вместо одного FULL JOIN.
        swap(["payments p FULL JOIN report r ON r.order_id = p.id\n     WHERE", "payments p LEFT JOIN report r ON r.order_id = p.id\n     WHERE"], ["        OR (r.order_id IS NOT NULL AND p.status <> 'succeeded')`", "        OR (r.order_id IS NOT NULL AND p.status <> 'succeeded')\n     UNION ALL\n     SELECT order_id, amount, 'нет у нас' FROM report WHERE order_id NOT IN (SELECT id FROM payments)`"]),
        // День считают смещением на три часа.
        swap(["(p.paid_at AT TIME ZONE 'Europe/Moscow')::date", "((p.paid_at AT TIME ZONE 'UTC') + interval '3 hours')::date"]),
      ],
      wrong: [
        // Сверяют итоги, но пишут запись каждый раз.
        (solution) => solution.replace(/  const \{ rows \}[\s\S]*?return rows;/, `  const { rows: [sum] } = await tx.query(
    \`SELECT (SELECT coalesce(sum(amount), 0) FROM payments
             WHERE status = 'succeeded' AND (paid_at AT TIME ZONE 'Europe/Moscow')::date = $1) AS ours,
            (SELECT coalesce(sum(amount), 0) FROM report) AS theirs\`,
    [day],
  );
  return sum.ours === sum.theirs ? [] : [{ id: 'итог', kind: 'сумма', amount: sum.theirs }];`),
        // Обычный JOIN: пропали те, у кого нет пары.
        swap(["FULL JOIN", "JOIN"]),
        // Только наши: платежа, которого у нас нет, не видно.
        swap(["FULL JOIN", "LEFT JOIN"]),
        // День по часам сервера.
        swap(["(p.paid_at AT TIME ZONE 'Europe/Moscow')::date", "p.paid_at::date"]),
        // День забыли вовсе.
        swap(["\n            AND (p.paid_at AT TIME ZONE 'Europe/Moscow')::date = $1", " AND $1::date IS NOT NULL"]),
        // Хороший итог не записали.
        swap(["    await new ChecksTable(tx).insert(day, differences.length);", "    if (differences.length > 0) await new ChecksTable(tx).insert(day, differences.length);"]),
        // Сумму подогнали.
        swap(["      else await openCase(", "      else if (kind === 'сумма') await tx.query('UPDATE payments SET amount = $2 WHERE id = $1', [id, amount]);\n      else await openCase("]),
        // Пропавшее сообщение тоже отдали человеку.
        swap(["      if (kind === 'состояние') await onPaid(tx, { order: id, amount: toText(amount) });\n      else await", "      await"], ["import { toText } from '../money.ts';\n", ""], ["import { onPaid } from '../payments/index.ts';\n", ""]),
        // Нашли и записали, но никому не сказали.
        swap(["      else await openCase(tx, id, `Сверка за ${day}: ${kind}`);\n", ""], ["import { openCase } from '../support/index.ts';\n", ""]),
      ],
    },
  ],
};
