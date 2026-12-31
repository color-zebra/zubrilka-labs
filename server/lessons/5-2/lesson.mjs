import { query } from "../../cli/db.mjs";
import { whileFailing } from "../../cli/design.mjs";
import { keeper } from "../../cli/http.mjs";
import { until } from "../../cli/measure.mjs";
import { atOnce } from "../../cli/queues.mjs";
import {
  book, bookingOf, bookingTurns, BOOKING, casesOf, eventAbout, goPay, ok, PAYMENT, paymentOf, postOffice, pressPay, putWaiting, said, service, serviceBook, setMail, settle, tell,
} from "../../cli/shop.mjs";
import { sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

const pageOf = ({ body }) => body?.page?.split("/").at(-1);
/** Все платежи этой брони в книге сервиса. */
async function atService(bookingId) {
  const ids = (await query("SELECT id FROM payments WHERE booking_id = $1", [bookingId])).map(({ id }) => id);
  const { payments } = await serviceBook();
  return payments.filter(({ order }) => ids.includes(order));
}
/** Сколько платежей всего завёл сервис после отметки: и те, о которых у нас записи нет. */
const count = async () => (await serviceBook()).payments.length;
const payments = (n) => `${n} ${n === 1 ? "платёж" : n < 5 ? "платежа" : "платежей"}`;

/** Гость доплатил по открытой странице, и бронь его. Замечание или null. */
async function finishes(booking, reply, story) {
  if (!ok(reply)) return `  ${story}, и сервер ответил ${said(reply)}. Ждали страницу оплаты.`;
  await settle(pageOf(reply));
  return (await bookingTurns(booking.id, "confirmed")) ? null : `  ${story}, открылась страница, гость заплатил. А бронь так и ${BOOKING[(await bookingOf(booking.id)).status]}.`;
}

const killWorkers = async () => {
  await keeper("POST /workers/kill?n=1");
  // База не сразу узнаёт, что исполнителя больше нет: оборвём его дела сами.
  await query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'worker'");
};

export default {
  title: "Раньше, чем ждали",
  tasks: [
    {
      file: "payments/pay.ts",
      async probe() {
        // Честный: одно нажатие, один платёж. Второе нажатие открывает ту же страницу.
        const quick = await book(1, 1);
        const first = await pressPay(quick);
        if (!ok(first)) return [`  Гостья нажимает «Оплатить», а сервер отвечает ${said(first)}.`];
        const again = await pressPay(quick);
        if (!ok(again)) return [`  Гостья вернулась со страницы оплаты и нажала «Оплатить» ещё раз, а сервер отвечает ${said(again)}. Ждали ту же страницу.`];
        if (pageOf(first) !== pageOf(again) || (await count()) !== 1) return [`  Гостья нажала «Оплатить» дважды, и сервис завёл ${payments(await count())} на одну бронь. Заплатить можно по каждому.`];
        const fine = await finishes(quick, again, "Гостья нажала «Оплатить»");
        if (fine) return [fine];

        // Банк отказал — можно попробовать ещё раз, и это уже другой платёж.
        const poor = await goPay(2, 2);
        await settle(poor.serviceId, "failed");
        await until(async () => (await paymentOf(poor.id)).status === "failed", 3000);
        const retried = await pressPay(poor.booking);
        if (ok(retried) && pageOf(retried) === poor.serviceId) return ["  Банк отказал, гость нажал «Оплатить» ещё раз, а открылась страница прежнего платежа. На ней написано «Банк отказал», и заплатить нечем. Для сервиса это та же самая просьба."];
        const second = await finishes(poor.booking, retried, "Банк отказал, гость нажал «Оплатить» ещё раз");
        if (second) return [second];

        // Две вкладки в один миг.
        const twins = await book(3, 3);
        const before = await count();
        await atOnce("LOCK TABLE payments IN ACCESS EXCLUSIVE MODE", [() => pressPay(twins), () => pressPay(twins)]);
        const [{ mine }] = await query("SELECT count(*)::integer AS mine FROM payments WHERE booking_id = $1", [twins.id]);
        if ((await count()) - before > 1) return [mine === 1
          ? `  Гость нажал «Оплатить» в двух вкладках в один миг. У нас платёж один, а сервис завёл ${payments((await count()) - before)}: он не узнал во второй просьбе первую.`
          : `  Гость нажал «Оплатить» в двух вкладках в один миг, и сервис завёл ${payments((await count()) - before)}. Обе просьбы посмотрели, что платежа ещё нет, и обе завели свой.`];

        // Сообщение раньше ответа, а ответа не дождались.
        await service("set", { mode: "раньше", delay: 3000 });
        const early = await book(4, 4);
        const start = await count();
        const tired = await pressPay(early);
        if (ok(tired)) return ["  Сервис думает почти четыре секунды, а сервер ждал его и дождался. Ждать дольше двух секунд нельзя: гость смотрит на пустую страницу."];
        if (!(await bookingTurns(early.id, "confirmed"))) return ["  Деньги списались сразу, и сообщение об этом пришло раньше, чем сервис ответил на просьбу завести платёж. Положить его было некуда, и бронь осталась без оплаты."];
        await pressPay(early);
        await sleep(300);
        if ((await count()) - start > 1) return [`  Сервис не успел ответить, гость нажал «Оплатить» ещё раз, и деньги списали ${(await count()) - start} раза.`];

        // Сервис просьбу выполнил, а ответ потерялся.
        await service("set", { mode: "поздно", delay: 50 });
        const lost = await book(5, 5);
        const known = await count();
        await pressPay(lost);
        await service("set", { mode: "отвечает" });
        const retry = await pressPay(lost);
        if ((await count()) - known > 1) return [`  Сервис завёл платёж, а его ответ потерялся. Гость нажал «Оплатить» ещё раз, и сервис завёл второй: он не понял, что просьба та же самая.`];
        const reached = await finishes(lost, retry, "Ответ сервиса потерялся, гость нажал «Оплатить» ещё раз");
        if (reached) return [reached];

        // Сервер убили, пока сервис думал.
        await service("set", { delay: 1500 });
        const killed = await book(6, 6);
        const calls = (await serviceBook()).calls.length;
        const knew = await count();
        const cut = pressPay(killed);
        await until(async () => (await serviceBook()).calls.length > calls, 3000, 20);
        await keeper("POST /restart-server");
        await cut;
        await until(async () => (await keeper("GET /state")).status === "running", 15_000);
        await service("set", { delay: 50 });
        const revived = await pressPay(killed);
        if ((await count()) - knew > 1) return ["  Сервер убили, пока сервис заводил платёж. Сервер поднялся, гость нажал «Оплатить» ещё раз, и у сервиса стало два платежа на одну бронь."];
        return [await finishes(killed, revived, "Сервер убили, пока сервис думал. Гость нажал «Оплатить» ещё раз")];
      },
      right: [
        // Страницу каждый раз спрашивают у сервиса: ключ тот же, значит, и платёж тот же.
        swap(["  if (payment.page) return { payment: payment.id, page: payment.page };\n", ""]),
        // Запирают не бронь, а слово: одну бронь оплачивают по одному.
        swap(["const booking = await new BookingsTable(tx).lock(bookingId);", "await tx.query('SELECT pg_advisory_xact_lock($1)', [bookingId]);\n  const booking = await new BookingsTable(tx).find(bookingId);"]),
      ],
      wrong: [
        // Новый номер на каждую попытку.
        swap(["(await payments.findWaiting(bookingId)) ?? ", ""]),
        // Не дождались ответа — запись стёрли.
        swap(["paymentService.create(payment.id, payment.amount, payment.id);", "paymentService.create(payment.id, payment.amount, payment.id).catch(async (error) => {\n    await transaction((tx) => tx.query('DELETE FROM payments WHERE id = $1', [payment.id]));\n    throw error;\n  });"]),
        // Ключа повтора нет.
        swap(["payment.amount, payment.id);", "payment.amount);"]),
        // Без замка: две вкладки.
        swap([".lock(bookingId)", ".find(bookingId)"]),
        // Ключ один на бронь: после отказа банка сервис отвечает про старый платёж.
        swap(["payment.amount, payment.id);", "payment.amount, `booking-${payment.booking_id}`);"]),
        // Запись и звонок в одной транзакции: не дождались ответа — нет и записи.
        swap(["  const payment = await transaction((tx) => findOrCreate(tx, guestId, bookingId, form));", "  return transaction(async (tx) => {\n  const payment = await findOrCreate(tx, guestId, bookingId, form);"], ["  await transaction((tx) => new PaymentsTable(tx).setService(payment.id, made));\n  return { payment: payment.id, page: made.page };", "  await new PaymentsTable(tx).setService(payment.id, made);\n  return { payment: payment.id, page: made.page };\n  });"]),
      ],
    },
    {
      file: "payments/accept.ts",
      async probe() {
        // Честный: заплатил, бронь подтверждена, письмо пришло.
        const honest = await goPay(1, 1);
        await settle(honest.serviceId);
        if (!(await bookingTurns(honest.booking.id, "confirmed"))) return ["  Гостья заплатила, сервер принял сообщение, а бронь через пять секунд так и ждёт оплаты. Записанное сообщение никто не разобрал."];
        if (!(await until(async () => (await postOffice()).letters.length > 0, 5000))) return ["  Гостья заплатила, бронь подтверждена, а письма о ней нет."];

        // Почта висит, а оплаты идут одна за другой.
        await setMail({ mode: "молчит" });
        const crowd = await putWaiting(100);
        const slow = [];
        for (let i = 0; i < crowd.length; i += 10) {
          slow.push(...(await Promise.all(crowd.slice(i, i + 10).map((one) => tell(eventAbout(one))))));
          if (slow.some((reply) => !ok(reply) || reply.ms > 1000)) break;
        }
        const late = slow.find((reply) => !ok(reply) || reply.ms > 1000);
        if (late) return [`  Почта молчит, а гости платят. На сообщение об оплате сервер ${ok(late) ? `ответил через ${(late.ms / 1000).toFixed(1).replace(".", ",")} с` : late.status ? `отвечает ${said(late)}` : "так и не ответил"}. Ждали 200 быстрее секунды: иначе сервис решит, что сообщение не дошло, и пришлёт его снова.`];
        const waiting = async () => (await query("SELECT count(*)::integer AS n FROM bookings WHERE id = ANY($1) AND status <> 'confirmed'", [crowd.map(({ booking }) => booking.id)]))[0].n;
        if (!(await until(async () => (await waiting()) === 0, 12_000, 100))) return [`  Почта молчит. Пришло сто сообщений об оплате, на каждое сервер ответил 200. Прошло двенадцать секунд, а оплаты всё ещё ждут броней: ${await waiting()}. Что-то одно держит все остальные: письмо, которое не уходит, или сообщение, которое разбирают снова и снова.`];
        await setMail({ mode: "отвечает" });

        // Базе не до нас: запись не удалась, значит, и отвечать «принято» нельзя.
        const [refused, stuck] = await putWaiting(2, 200);
        const message = eventAbout(refused);
        const answer = await whileFailing({ table: "payment_events", event: "INSERT" }, () => whileFailingToo(() => tell(message)));
        if (ok(answer)) return [`  База не приняла запись о сообщении, а сервер ответил сервису ${said(answer)}. Сервис успокоился и больше его не пришлёт, а у нас этой оплаты нет.`];
        const repeat = await tell(message);
        if (!ok(repeat)) return [`  База снова работает, сервис повторил сообщение, а сервер отвечает ${said(repeat)}.`];
        if (!(await bookingTurns(refused.booking.id, "confirmed"))) return ["  База не приняла сообщение с первого раза. Сервис повторил его, сервер ответил 200, а бронь так и ждёт оплаты."];

        // Исполнителя убивают посреди дела.
        await query(`CREATE FUNCTION lab_slow() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(20); RETURN NEW; END $$;
          CREATE TRIGGER lab_slow BEFORE UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION lab_slow();`);
        const heavy = await tell(eventAbout(stuck), { timeout: 3000 });
        if (!ok(heavy) || heavy.ms > 1000) return [`  База занята бронями и отвечает медленно. На сообщение об оплате сервер ${ok(heavy) ? "ответил позже чем через секунду" : heavy.status ? `отвечает ${said(heavy)}` : "так и не ответил"}. Чтобы ответить, хватит одной записи: само дело подождёт.`];
        await until(async () => (await query("SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'worker' AND wait_event = 'PgSleep'")).length > 0, 5000, 30);
        await killWorkers();
        await query("DROP TRIGGER lab_slow ON bookings");
        await keeper("POST /workers?count=1");
        if (!(await bookingTurns(stuck.booking.id, "confirmed", 8000))) return ["  Исполнитель взял сообщение об оплате, и посреди дела его убили. Новый исполнитель работает восемь секунд, а бронь так и ждёт оплаты: сообщение отмечено разобранным, хотя дело не сделано."];
        return [];
      },
      right: [
        // Пишут сразу в базу, без готовой таблицы.
        swap(["new EventsTable(tx).insert(event)", "tx.query('INSERT INTO payment_events (id, body) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING', [event.id, JSON.stringify(event)])"], ["import { EventsTable } from './events.table.ts';\n\n/**", "/**"]),
        // Отметка раньше дела, но в той же транзакции: порядок внутри неё неважен.
        swap(["    await onEvent(tx, event);\n    await events.markDone(event.id);", "    await events.markDone(event.id);\n    await onEvent(tx, event);"]),
      ],
      wrong: [
        // Делают всё до ответа, хоть и без письма.
        swap(["new EventsTable(tx).insert(event)", "onEvent(tx, event)"]),
        // Записали, но не дождались: ответ 200 ничего не обещает.
        swap(["  await transaction((tx) => new EventsTable(tx).insert(event));", "  transaction((tx) => new EventsTable(tx).insert(event)).catch(() => {});"]),
        // Отметили «сделано» в отдельной транзакции, раньше дела.
        swap(["  return transaction(async (tx) => {\n    const events = new EventsTable(tx);\n    const event = await events.next();\n    if (!event) return false;\n    await onEvent(tx, event);\n    await events.markDone(event.id);\n    return true;\n  });", "  const event = await transaction(async (tx) => {\n    const events = new EventsTable(tx);\n    const next = await events.next();\n    if (next) await events.markDone(next.id);\n    return next;\n  });\n  if (!event) return false;\n  await transaction((tx) => onEvent(tx, event));\n  return true;"]),
        // Отметить забыли: первое сообщение разбирают без конца.
        swap(["    await events.markDone(event.id);\n", ""]),
        // Письмо по-прежнему шлют посреди дела, только теперь держат исполнителя.
        swap(["await new JobsTable(tx).add('letter', { bookingId });", "await sendLetter(bookingId);"]),
        // Письма не шлют вовсе.
        swap(["  await new JobsTable(tx).add('letter', { bookingId });\n", ""]),
      ],
    },
    {
      file: "payments/on-paid.ts",
      async probe() {
        /** Прислать сообщение и подождать, пока его разберут. */
        const say = async (payment, type) => {
          const event = eventAbout(payment, type);
          const reply = await tell(event);
          if (!ok(reply)) return `  Пришло сообщение «${type}», и сервер ответил ${said(reply)}. Повторять его бесполезно, оно не изменится. Ждали 200.`;
          const done = await until(async () => (await query("SELECT done FROM payment_events WHERE id = $1", [event.id]))[0]?.done, 5000);
          return done ? null : `  Пришло сообщение «${type}», спорное: у нас платёж «${PAYMENT[(await paymentOf(payment.id)).status]}». Прошло пять секунд, а оно не разобрано. За ним стоят остальные.`;
        };
        const statusIs = async ({ id }, wanted, story) => {
          const { status } = await paymentOf(id);
          return status === wanted ? null : `  ${story} Платёж у нас записан как «${PAYMENT[status]}», а должен остаться «${PAYMENT[wanted]}».`;
        };
        const settled = async (payment) => until(async () => (await query("SELECT 1 FROM jobs WHERE state = 'waiting' AND payload->>'paymentId' = $1", [payment.id])).length === 0, 9000);

        // Честный: банк отказал, гость попробовал снова и заплатил.
        const honest = await goPay(1, 1);
        await settle(honest.serviceId, "failed");
        await until(async () => (await paymentOf(honest.id)).status === "failed", 5000);
        const refused = await statusIs(honest, "failed", "Банк отказал, сервис это сообщил.");
        if (refused) return [refused.replace("остаться", "быть")];
        const next = await pressPay(honest.booking);
        if (!ok(next)) return [`  Банк отказал, гостья нажала «Оплатить» ещё раз, а сервер отвечает ${said(next)}.`];
        await settle(pageOf(next));
        if (!(await bookingTurns(honest.booking.id, "confirmed"))) return ["  Банк отказал, гостья попробовала ещё раз и заплатила. А бронь не подтверждена."];

        /** Гость заплатил, бронь подтверждена. */
        const paid = async (guest) => {
          const payment = await goPay(guest, guest);
          await settle(payment.serviceId);
          await bookingTurns(payment.booking.id, "confirmed");
          return payment;
        };

        // Опоздавшее «ждём» и «не прошёл» о платеже, который прошёл: сервис на вопрос подтверждает нашу запись.
        const stale = await paid(2);
        for (const type of ["waiting", "failed"]) {
          const trouble = (await say(stale, type)) ?? (await statusIs(stale, "succeeded", `Гость заплатил, а потом пришло опоздавшее «${type}».`));
          if (trouble) return [trouble];
        }
        await settled(stale);
        const { status } = await bookingOf(stale.booking.id);
        if (status !== "confirmed") return [`  Гость заплатил, потом пришло опоздавшее «failed». Бронь ${BOOKING[status]}, а деньги у нас.`];
        const extra = await casesOf(stale.id);
        if (extra.length) return [`  Гость заплатил, потом пришло опоздавшее «failed». Сервис на вопрос отвечает: платёж прошёл, как у нас и записано. А у поддержки всё равно дело: «${extra[0].reason}». Сообщение просто опоздало, разбирать тут нечего.`];

        // «Прошёл» о платеже, который у нас не прошёл, и сервис это подтверждает. Но отвечает он не с первого раза.
        const back = await goPay(3, 3);
        await settle(back.serviceId, "failed");
        await until(async () => (await paymentOf(back.id)).status === "failed", 5000);
        await service("rewrite", { id: back.serviceId, status: "succeeded" });
        await service("set", { answers: ["отказывает", "молчит"] });
        const surprise = await say(back, "succeeded");
        if (surprise) return [surprise];

        // Пока сервис молчит на вопрос, соседи платят как обычно.
        const neighbor = await goPay(4, 4);
        await settle(neighbor.serviceId, "succeeded", true);
        if (!(await bookingTurns(neighbor.booking.id, "confirmed", 2000))) return ["  По одному платежу сервер переспрашивает сервис, а тот молчит. В это время заплатил другой гость, и его бронь за две секунды не подтвердилась: один спор держит всех."];
        const fixed = async () => (await casesOf(back.id)).length > 0 || ((await paymentOf(back.id)).status === "succeeded" && (await bookingOf(back.booking.id)).status === "confirmed");
        if (!(await until(fixed, 12_000, 100))) return ["  У нас платёж «не прошёл», а сервис прислал «прошёл» и на вопрос отвечает то же самое, хотя и не с первого раза. Деньги у нас, прошло двенадцать секунд, а ни брони, ни дела для поддержки нет."];

        // У нас «прошёл», а сервис говорит, что нет: денег мы не получим.
        const gone = await paid(5);
        await service("rewrite", { id: gone.serviceId, status: "failed" });
        const bad = await say(gone, "failed");
        if (bad) return [bad];
        if (!(await until(async () => (await casesOf(gone.id)).length > 0, 8000, 100))) return ["  Бронь подтверждена, а сервис сообщил, что платёж не прошёл, и на вопрос отвечает то же самое. Гость поедет бесплатно, и никто об этом не узнает. Ждали дело для поддержки."];
        const same = await statusIs(gone, "succeeded", "Сервис передумал насчёт прошедшего платежа.");
        return [same && `${same} Менять такую запись должен человек, а не сообщение.`];
      },
      right: [
        // Спрашивают на каждый спор, даже если у нас такого платежа нет: на «не слышал» отвечать нечем.
        swap(["  if (payment?.status === 'succeeded') await new JobsTable(tx).add('ask', { paymentId: payment.id });", "  else if (payment?.status !== 'failed') await new JobsTable(tx).add('ask', { paymentId: event.order });"]),
      ],
      wrong: [
        // Записывают последнее, что услышали.
        swap(["if (payment?.status === 'waiting') await payments.markFailed(payment.id);\n  if (payment?.status === 'succeeded') await new JobsTable(tx).add('ask', { paymentId: payment.id });", "if (payment) await tx.query(\"UPDATE payments SET status = 'failed' WHERE id = $1\", [payment.id]);"]),
        // Спор отвергают ошибкой.
        swap(["if (payment?.status === 'succeeded') await new JobsTable(tx).add('ask', { paymentId: payment.id });", "if (payment?.status === 'succeeded') throw new Error('Платёж уже прошёл');"]),
        // Спор не замечают.
        swap(["  if (payment?.status === 'succeeded') await new JobsTable(tx).add('ask', { paymentId: payment.id });\n", ""]),
        // Спрашивают сервис прямо здесь, и все стоят.
        swap(["if (payment?.status === 'failed') return new JobsTable(tx).add('ask', { paymentId: payment.id });", "if (payment?.status === 'failed') {\n    const { askService } = await import('./ask-service.ts');\n    return askService(payment.id);\n  }"]),
        // Дело заводят, не спросив: опоздавшее сообщение тоже попадает к поддержке.
        swap(["if (payment?.status === 'succeeded') await new JobsTable(tx).add('ask', { paymentId: payment.id });", "if (payment?.status === 'succeeded') await openCase(tx, payment.id, 'Сервис передумал');"]),
        // Сервис не ответил — решили, что всё в порядке.
        swap(["await paymentService.findByOrder(paymentId);\n", "await paymentService.findByOrder(paymentId).catch(() => null);\n  if (!theirs) return;\n"]),
        // Верят тому, что ответил сервис, и молча переписывают у себя.
        swap(["    await openCase(tx, paymentId, `У нас платёж «${ours?.status}», у сервиса «${theirs?.status}»`);", "    await tx.query('UPDATE payments SET status = $2 WHERE id = $1', [paymentId, theirs?.status]);"]),
      ],
    },
  ],
};

/** То же для таблицы заданий: вдруг сообщение кладут прямо туда. */
const whileFailingToo = async (work) => {
  await query("CREATE TRIGGER lab_fail BEFORE INSERT ON jobs FOR EACH ROW EXECUTE FUNCTION lab_fail()");
  try {
    return await work();
  } finally {
    await query("DROP TRIGGER lab_fail ON jobs");
  }
};
