import { query } from "../../cli/db.mjs";
import { addDays } from "../../cli/design.mjs";
import { get, post } from "../../cli/http.mjs";
import { until } from "../../cli/measure.mjs";
import { atOnce } from "../../cli/queues.mjs";
import { book, bookingTurns, casesOf, goPay, lettersTo, money, ok, putWaiting, refundsOf, said, service, settle } from "../../cli/shop.mjs";
import { PAYMENTS, sleep, Stop } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

const daysOf = ({ day, nights }) => Array.from({ length: nights }, (_, i) => addDays(day, i));
/** Сколько сервер готов вернуть за эти ночи, копейки. */
async function priceOf(booking, days) {
  const reply = await get(`/bookings/${booking.id}/nights/${days.join(",")}`);
  return ok(reply) ? reply.body.amount : said(reply);
}
const exact = (kopecks) => (Number.isFinite(kopecks) ? money(kopecks) : `«${kopecks}»`);

/** Гость заплатил, бронь подтверждена. */
async function paid(guest, flat, options) {
  const payment = await goPay(guest, flat, options);
  await settle(payment.serviceId);
  await bookingTurns(payment.booking.id, "confirmed");
  return { ...payment, guest };
}
/** Поддержка открыла форму: номер будущего возврата. */
const openForm = async ({ booking }) => (await get(`/bookings/${booking.id}/refund-form`)).body.id;
const press = (id, { booking }, amount, way = "service") => post("/refunds", { id, bookingId: booking.id, amount, way, reason: "нет горячей воды" });
const give = async (payment, amount, way) => press(await openForm(payment), payment, amount, way);
const kopecks = (list) => list.reduce((sum, { amount }) => sum + Math.round(Number(amount) * 100), 0);
/** Сколько гость получит назад: через сервис и переводом со счёта. */
const throughService = async ({ serviceId }) => kopecks(await refundsOf(serviceId));
const byBank = async ({ id }) => Number((await query("SELECT coalesce(sum(amount), 0) AS sum FROM refunds WHERE payment_id = $1 AND way = 'bank' AND status <> 'failed'", [id]))[0].sum);
const reaches = (payment, sum, ms = 6000) => until(async () => (await throughService(payment)) >= sum, ms);

const SMALL = "2033-05-14";
const BIG = "2033-05-15";
/** Возврат прямо в книге. */
const putRefund = ({ id }, amount, { way = "service", status = "done", at = `${SMALL}T15:00:00Z` } = {}) =>
  query("INSERT INTO refunds (id, payment_id, amount, way, reason, status, done_at) VALUES ('r-' || nextval('refund_numbers'), $1, $2, $3, 'проверка', $4, $5)", [id, amount, way, status, status === "asked" ? null : at]);

export default {
  title: "Вернуть половину",
  tasks: [
    {
      file: "bookings/nights.ts",
      async probe() {
        const each = async (booking) => Promise.all(daysOf(booking).map((day) => priceOf(booking, [day])));
        for (const [flat, nights, story] of [[22, 3, "Три ночи по акции стоят 9 000 ₽."], [20, 3, "Три ночи по акции стоят 10 000 ₽."], [21, 7, "Семь ночей по акции стоят 1 ₽."]]) {
          const booking = await book(flat, flat, { nights }).catch((error) => {
            throw error instanceof Stop ? new Stop(`${story} ${error.message}`) : error;
          });
          const prices = await each(booking);
          const strange = prices.find((price) => !Number.isInteger(price));
          if (typeof strange === "string" && /^\d+$/.test(strange)) return [`  ${story} За одну ночь сервер готов вернуть «${strange}», и это строка, а не число. Сложатся такие ночи как буквы. Приведите сумму к целому прямо в запросе: ::bigint.`];
          if (strange !== undefined) return [`  ${story} За одну ночь сервер готов вернуть ${exact(strange)}. Ждали целое число копеек.`];
          const sum = prices.reduce((a, b) => a + b, 0);
          const list = prices.map((price) => money(price)).join(" + ");
          if (sum !== booking.total) return [`  ${story} Возвращаем по одной ночи: ${list} = ${money(sum)}. Ждали ровно ${money(booking.total)}.`];
          if (Math.max(...prices) - Math.min(...prices) > 1) return [`  ${story} Ночи поделены так: ${list}. Одной досталась вся лишняя мелочь. Ждали, что цены ночей отличаются не больше чем на копейку.`];
          const pair = await priceOf(booking, daysOf(booking).slice(1, 3));
          if (pair !== prices[1] + prices[2]) return [`  ${story} Вторая ночь ${money(prices[1])}, третья ${money(prices[2])}, а за обе сразу сервер готов вернуть ${exact(pair)}.`];
        }
        const old = await book(23, 20, { day: "2033-08-01", nights: 3 });
        const before = await each(old);
        // Прошёл месяц: акция кончилась, квартира подорожала.
        await query("DELETE FROM offers");
        await query("UPDATE flats SET price = price * 2");
        const after = await each(old);
        if (`${after}` !== `${before}`) return [`  Гость бронировал три ночи за 10 000 ₽. Через месяц акция кончилась, квартира подорожала, и за третью ночь сервер готов вернуть ${exact(after[2])} вместо ${exact(before[2])}.`];
        const [{ sum }] = await query("SELECT coalesce(sum(price), 0) AS sum FROM nights WHERE booking_id = $1", [old.id]);
        return [Number(sum) === old.total ? null : `  Гость бронировал три ночи за 10 000 ₽, ${Number(sum) ? `а цены этих ночей в таблице nights складываются в ${money(Number(sum))}` : "а в таблице nights об этих ночах ничего нет"}. Цену ночи записывают при бронировании: поменяется формула — не поменяется то, что уже обещали.`];
      },
      right: [
        // Лишние копейки — последним ночам, но тоже по одной.
        swap(["(i < extra ? 1 : 0)", "(i >= parts - extra ? 1 : 0)"]),
        // Делят так: округлили первую, остальное поделили дальше.
        swap(["  const base = Math.floor(total / parts);\n  const extra = total - base * parts;\n  return Array.from({ length: parts }, (_, i) => base + (i < extra ? 1 : 0));", "  if (parts === 1) return [total];\n  const first = Math.ceil(total / parts);\n  return [first, ...split(total - first, parts - 1)];"]),
      ],
      wrong: [
        // Округлили каждую.
        swap(["base + (i < extra ? 1 : 0)", "Math.round(total / parts)"]),
        // Округлили вверх, чтобы не обидеть.
        swap(["base + (i < extra ? 1 : 0)", "Math.ceil(total / parts)"]),
        // Вся мелочь — последней ночи.
        swap(["(i < extra ? 1 : 0)", "(i === parts - 1 ? extra : 0)"]),
        // Дробные копейки.
        swap(["base + (i < extra ? 1 : 0)", "total / parts"]),
        // Считают заново по сегодняшней цене.
        swap(["    'SELECT coalesce(sum(price), 0)::bigint AS sum FROM nights WHERE booking_id = $1 AND day = ANY($2)',\n    [bookingId, days],", "    'SELECT coalesce(o.total / 3, f.price) * $2::integer AS sum FROM bookings b JOIN flats f ON f.id = b.flat_id LEFT JOIN offers o ON o.flat_id = f.id WHERE b.id = $1',\n    [bookingId, days.length],"]),
        // Не записали: всякий раз делят заново.
        swap(["  for (const [i, price] of split(booking.total, booking.nights).entries()) {\n    await tx.query(\n      'INSERT INTO nights (booking_id, day, price) VALUES ($1, $2::date + $3::integer, $4)',\n      [booking.id, booking.day, i, price],\n    );\n  }\n", ""], ["  const { rows: [{ sum }] } = await tx.query(\n    'SELECT coalesce(sum(price), 0)::bigint AS sum FROM nights WHERE booking_id = $1 AND day = ANY($2)',\n    [bookingId, days],\n  );\n  return sum;", "  const { rows: [b] } = await tx.query('SELECT day, nights, total FROM bookings WHERE id = $1', [bookingId]);\n  const nth = (day: string) => (Date.parse(day) - Date.parse(b.day)) / 86_400_000;\n  return days.reduce((sum, day) => sum + split(b.total, b.nights)[nth(day)], 0);"]),
      ],
    },
    {
      file: "refunds/ask-refund.ts",
      async probe() {
        // Честный: вернули тремя частями, больше возвращать нечего.
        const thirds = await paid(1, 1);
        for (let i = 1; i <= 3; i += 1) {
          const reply = await give(thirds, 420_000);
          if (!ok(reply)) return [`  Гостья заплатила ${money(thirds.booking.total)}. Возвращаем третью часть, раз ${i}-й, а сервер отвечает ${said(reply)}.`];
        }
        if (!(await reaches(thirds, thirds.booking.total))) return [`  Поддержка вернула три раза по 4 200 ₽, а через сервис ушло ${money(await throughService(thirds))}.`];
        const more = await give(thirds, 100);
        if (ok(more)) return ["  Гостье вернули всё, что она заплатила. Поддержка возвращает ещё рубль, и сервер соглашается."];
        if (more.status >= 500) return [`  Гостье уже вернули всё. Поддержка возвращает ещё рубль, а сервер отвечает ${said(more)}. Ждали понятный отказ: 409.`];

        // Одну кнопку нажали дважды.
        const half = await paid(2, 2);
        const id = await openForm(half);
        await atOnce("LOCK TABLE refunds IN ACCESS EXCLUSIVE MODE", [() => press(id, half, 465_000), () => press(id, half, 465_000)]);
        const third = await press(id, half, 465_000);
        if (third.status >= 500) return [`  Поддержка нажала «Вернуть» ещё раз в той же форме, а сервер отвечает ${said(third)}. Такой возврат уже записан: так и скажите.`];
        await reaches(half, 465_000);
        await sleep(700);
        const got = await throughService(half);
        if (got !== 465_000) return [`  Гость заплатил ${money(half.booking.total)}, вернуть обещали половину, 4 650 ₽. Кнопку в одной и той же форме нажали несколько раз, и гость получит ${money(got)}.`];

        // Две половины, а потом всё.
        const rest = await give(half, 465_000);
        if (!ok(rest)) return [`  Гостю вернули половину. Через день возвращают вторую, из новой формы, а сервер отвечает ${said(rest)}.`];
        const all = await give(half, half.booking.total);
        if (ok(all)) return ["  Гостю вернули половину и ещё половину. Потом бронь отменили, программа просит вернуть всё, и сервер соглашается."];

        // Половину Римма перевела со счёта.
        const bank = await paid(3, 3);
        const moved = await give(bank, 810_000, "bank");
        if (!ok(moved)) return [`  Римма записывает в форме перевод со счёта, 8 100 ₽ из ${money(bank.booking.total)}, а сервер отвечает ${said(moved)}.`];
        const full = await give(bank, bank.booking.total);
        if (ok(full)) return [`  Половину гостю перевели со счёта и записали это в форме. Потом сервер согласился вернуть через сервис все ${money(bank.booking.total)}. Гость получит в полтора раза больше, чем заплатил.`];
        const other = await give(bank, 810_000);
        if (!ok(other)) return [`  Половину гостю перевели со счёта. Вторую возвращают через сервис, а сервер отвечает ${said(other)}.`];
        await reaches(bank, 810_000);
        await sleep(700);
        if ((await throughService(bank)) !== 810_000) return [`  Половину Римма перевела со счёта сама, а сервер отправил через сервис ${money(await throughService(bank))}. Перевод со счёта надо только записать.`];
        if ((await byBank(bank)) !== 810_000) return ["  Перевод со счёта записали в форме, а в таблице refunds его нет. Через месяц никто не вспомнит, куда ушли эти деньги."];

        // Двое в один миг, и дороги у них разные.
        const two = await paid(4, 4);
        const forms = [await openForm(two), await openForm(two)];
        const replies = await atOnce("LOCK TABLE refunds IN ACCESS EXCLUSIVE MODE", [
          () => press(forms[0], two, two.booking.total, "bank"), () => press(forms[1], two, two.booking.total),
        ]);
        const yes = replies.filter(ok).length;
        if (yes > 1) return [`  Римма записывает перевод со счёта, и в тот же миг сменщица Жанны возвращает деньги через сервис. Сервер согласился с обеими: гость заплатил ${money(two.booking.total)}, а получит вдвое больше.`];
        return [yes === 1 ? null : `  Два оператора в один миг возвращают одни и те же деньги, и сервер отказал обоим: ${replies.map(said).join(", ")}. Ждали, что один возврат пройдёт.`];
      },
      right: [
        // Запирают строку и сравнивают сами.
        swap(["    await new PaymentsTable(tx).addRefunded(payment.id, form.amount);", "    const locked = (await new PaymentsTable(tx).lock(payment.id))!;\n    if (locked.refunded + form.amount > locked.amount) throw new Refusal(409, 'Больше, чем заплатили');\n    await new PaymentsTable(tx).addRefunded(payment.id, form.amount);"]),
        // На знакомый номер отвечают тем же возвратом.
        swap(["    // Строка платежа одна на всех", "    await new PaymentsTable(tx).lock(payment.id);\n    const known = await refunds.find(form.id);\n    if (known) return known;\n    // Строка платежа одна на всех"]),
      ],
      wrong: [
        // Проверка в коде, как была.
        swap(["    await new PaymentsTable(tx).addRefunded(payment.id, form.amount);", "    const returned = (await refunds.findAlive(payment.id)).reduce((sum, { amount }) => sum + amount, 0);\n    if (returned + form.amount > payment.amount) throw new Refusal(409, 'Больше, чем заплатили');"]),
        // Предел знает только о возвратах через сервис.
        swap(["    await new PaymentsTable(tx).addRefunded", "    if (form.way === 'service') await new PaymentsTable(tx).addRefunded"]),
        // Номер выдают при нажатии.
        swap(["{ ...form, payment_id: payment.id }", "{ ...form, id: await refunds.nextId(), payment_id: payment.id }"]),
        // Перевод со счёта заодно отправили и через сервис.
        swap(["if (form.way === 'service') await new JobsTable", "await new JobsTable"]),
        // Перевод посчитали, а возврат не записали.
        swap(["    const refund = await refunds.insert", "    if (form.way === 'bank') return { id: form.id, status: 'done' };\n    const refund = await refunds.insert"]),
        // Отказ базы ушёл поддержке как поломка.
        swap(["    if (error.code === OVER) throw new Refusal(409, 'Больше, чем заплатили');\n", ""]),
        // Записали, а сервис не попросили.
        swap(["    if (form.way === 'service') await new JobsTable(tx).add('refund', { refundId: refund.id });\n", ""]),
      ],
    },
    {
      file: "refunds/send-refund.ts",
      async probe() {
        const letters = async ({ guest }) => (await lettersTo(guest)).filter(({ subject }) => subject.startsWith("Возвращаем"));
        const wrote = (payment) => until(async () => (await letters(payment)).length > 0, 5000);
        const statusOf = async ({ id }) => (await query("SELECT status FROM refunds WHERE payment_id = $1 ORDER BY created_at DESC LIMIT 1", [id]))[0]?.status;

        // Честный: вернули с первого раза.
        const honest = await paid(1, 1);
        await give(honest, 630_000);
        if (!(await reaches(honest, 630_000))) return ["  Поддержка вернула гостье половину, а у сервиса через шесть секунд ни одного возврата."];
        if (!(await wrote(honest))) return ["  Сервис принял возврат, а гостье об этом не написали."];
        if (!(await until(async () => (await statusOf(honest)) === "done", 3000))) return [`  Сервис принял возврат, а у нас он до сих пор «${await statusOf(honest)}». Ждали done.`];

        // Сервис вернул, но ответ потерялся. И ещё раз.
        const lost = await paid(2, 2);
        await service("set", { refundPlan: ["поздно", "поздно"] });
        await give(lost, 465_000);
        await until(async () => (await statusOf(lost)) === "done", 12_000);
        await sleep(500);
        const back = await throughService(lost);
        if (back !== 465_000) return [`  Возвращаем гостю половину, 4 650 ₽. Сервис вернул, но ответ потерялся, и сервер попросил ещё раз. Гость получил ${money(back)}.`];
        if ((await statusOf(lost)) !== "done") return ["  Ответ сервиса дважды терялся, на третий раз он ответил: деньги ушли. А у нас возврат так и не отмечен."];
        if (!(await wrote(lost))) return ["  Деньги ушли гостю с третьей попытки, а письма об этом нет."];

        // Сервис твёрдо сказал «нет».
        const refused = await paid(3, 3);
        await give(refused, 810_000);
        await reaches(refused, 810_000);
        await wrote(refused);
        await service("set", { refundPlan: ["денег нет"] });
        await give(refused, 810_000);
        await until(async () => (await statusOf(refused)) === "failed", 4000);
        await sleep(700);
        if ((await letters(refused)).length > 1) return ["  Сервис отказал: мало денег на балансе. А гостю написали, что деньги возвращают."];
        if (!(await casesOf(refused.id)).length) return ["  Сервис отказал в возврате: мало денег на балансе. Поддержка об этом не узнала: дела нет."];
        // О том же отказе узнали второй раз.
        const [{ id }] = await query("SELECT id FROM refunds WHERE payment_id = $1 ORDER BY created_at DESC LIMIT 1", [refused.id]);
        await query("INSERT INTO jobs (kind, payload) VALUES ('refund', $1)", [JSON.stringify({ refundId: id })]);
        await until(async () => (await query("SELECT 1 FROM jobs WHERE kind = 'refund' AND state = 'waiting'")).length === 0, 8000);
        const over = await give(refused, refused.booking.total);
        if (ok(over)) return ["  Гостю вернули половину. Вторую сервис вернуть отказался, и об отказе мы узнали дважды. Теперь сервер готов вернуть всю сумму целиком: предел освободили два раза."];
        // Назавтра деньги на балансе есть.
        const tomorrow = await give(refused, 810_000);
        if (!ok(tomorrow)) return [`  Вчера сервис отказал: мало денег. Сегодня деньги есть, поддержка открыла новую форму и возвращает ту же половину. А сервер отвечает ${said(tomorrow)}. Вчерашний отказ не освободил предел.`];
        if (!(await reaches(refused, refused.booking.total))) return ["  Сегодня деньги на балансе есть, а новый возврат до сервиса не дошёл."];
        await until(async () => (await letters(refused)).length > 1, 4000);
        const total = (await letters(refused)).length;
        return [total === 2 ? null : `  Гостю вернули деньги двумя половинами, а писем о возврате он получил ${total}. Ждали два.`];
      },
      right: [
        // Сначала смотрят, не разобрались ли уже с этим возвратом.
        swap(["  // Не ответил — будет ошибка", "  if (refund.status !== 'asked') return;\n  // Не ответил — будет ошибка"]),
      ],
      wrong: [
        // Новый ключ на каждую попытку.
        swap(["paymentService.refund(payment, refund, refund.id)", "paymentService.refund(payment, refund, randomUUID())"]),
        // Ключа нет.
        swap(["paymentService.refund(payment, refund, refund.id)", "paymentService.refund(payment, refund)"]),
        // «Нет» не заметили: деньги «ушли».
        swap(["const done = made.status === 'succeeded';", "const done = true;"]),
        // На «нет» просят снова, с тем же ключом.
        swap(["  await transaction(async (tx) => {\n    const done", "  if (made.status === 'failed') throw new Error(made.reason);\n  await transaction(async (tx) => {\n    const done"]),
        // Предел не вернули.
        swap(["    await new PaymentsTable(tx).addRefunded(payment.id, -refund.amount);\n", ""]),
        // Предел вернули дважды.
        swap(["    if (!(await new RefundsTable(tx).finish(refundId, done ? 'done' : 'failed'))) return;\n", "    await new RefundsTable(tx).finish(refundId, done ? 'done' : 'failed');\n"]),
        // Пишут гостю, ещё не спросив сервис.
        swap(["  // Не ответил — будет ошибка", "  await transaction((tx) => new JobsTable(tx).add('refund-letter', { refundId }));\n  // Не ответил — будет ошибка"], ["    if (done) return new JobsTable(tx).add('refund-letter', { refundId });\n", "    if (done) return;\n"]),
        // Поддержка об отказе не узнает.
        swap(["    await openCase(tx, payment.id, `Возврат ${refundId} не вышел: ${made.reason}`);\n", ""]),
      ],
    },
    {
      file: "books/payout.ts",
      async probe() {
        const askDay = async (day) => {
          const reply = await get(`/books/${day}/payout`);
          return ok(reply) ? reply.body : { trouble: `  Спрашиваем, сколько придёт на счёт за ${day}, а сервер отвечает ${said(reply)}.` };
        };
        /** Платежи прямо в книге: суммы в копейках, все на одну снятую бронь — здесь важны только деньги. */
        const [{ booking }] = await putWaiting(1);
        await query("DELETE FROM payments");
        const putPaid = async (amounts, at) => (await query("INSERT INTO payments (id, booking_id, amount, status, paid_at) SELECT 'p-' || nextval('payment_numbers'), $1, a, 'succeeded', $3 FROM unnest($2::bigint[]) AS a RETURNING id, amount", [booking.id, amounts, at])).map(({ id, amount }) => ({ id, amount: Number(amount) }));

        // Маленький день, его можно посчитать в уме: 12 600 + 9 400 + 7 800, один вернул половину.
        const [first] = await putPaid([1_260_000], `${SMALL}T09:00:00Z`);
        const [second] = await putPaid([940_000, 780_000], `${SMALL}T10:00:00Z`);
        const plain = await askDay(SMALL);
        if (plain.trouble) return [plain.trouble];
        if (plain.payout !== 2_980_000 - 71_520) return [`  Три оплаты: 12 600, 9 400 и 7 800 ₽, возвратов нет. Комиссия 2,4 % с каждой: 302,40 + 225,60 + 187,20. На счёт придёт ${money(2_908_480)}, а сервер насчитал ${exact(plain.payout)}.`];
        await putRefund(first, 630_000);
        const small = await askDay(SMALL);
        if (small.payout !== 2_278_480) return [`  За день три оплаты: 12 600, 9 400 и 7 800 ₽. Одному гостю вернули 6 300 ₽. ${small.payout === plain.payout ? "" : "Комиссию с оплаты сервис при возврате не отдаёт. "}На счёт придёт ${money(2_278_480)}, а сервер насчитал ${exact(small.payout)}${small.payout === plain.payout ? ", как будто возврата не было" : ""}.`];
        await putRefund(second, 100_000, { way: "bank" });
        const bank = await askDay(SMALL);
        if (bank.payout !== 2_278_480) return [`  Римма перевела гостю 1 000 ₽ со счёта «Ключа». Сервис об этом не знает и пришлёт прежние ${money(2_278_480)}. А сервер насчитал ${exact(bank.payout)}.`];
        await putRefund(second, 200_000, { status: "asked" });
        await putRefund(second, 300_000, { status: "failed" });
        const waiting = await askDay(SMALL);
        if (waiting.payout !== 2_278_480) return [`  Один возврат ещё не отправлен, другой не вышел: эти деньги сервис не отдавал. На счёт придёт ${money(2_278_480)}, а сервер насчитал ${exact(waiting.payout)}.`];

        // Большой день: 1800 оплат. Числа каждый раз одни и те же.
        let seed = 337;
        const next = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
        const many = await putPaid(Array.from({ length: 1800 }, () => (3000 + Math.floor(next() * 19_000)) * 100), `${BIG}T12:00:00Z`);
        await service("put", many.map(({ id, amount }) => ({ order: id, amount: `${amount / 100}.00`, status: "succeeded", at: Date.parse(`${BIG}T12:00:00Z`) })));
        const report = await (await fetch(`${PAYMENTS}/v1/report?day=${BIG}`)).json();
        const wanted = report.payments.reduce((sum, { amount, fee }) => sum + Math.round(Number(amount) * 100) - Math.round(Number(fee) * 100), 0);
        const big = await askDay(BIG);
        if (big.trouble) return [big.trouble];
        const gap = Math.abs(big.payout - wanted);
        return [gap === 0 ? null : `  За день 1800 оплат. На счёт пришло ${money(wanted)}, а сервер насчитал ${exact(big.payout)}. Расходится на ${gap < 100 ? `${gap} коп.` : `${money(gap)}.`}`];
      },
      right: [
        // Дробная ставка: при 2,4 % и целых копейках ровно половины не бывает, и она не подводит.
        swap(["Math.round((amount * 24) / 1000)", "Math.round(amount * 0.024)"]),
        // Комиссию считает база.
        swap(["  const fee = rows.reduce((sum, { amount }) => sum + Math.round((amount * 24) / 1000), 0);", "  const { rows: [{ fee }] } = await tx.query(\n    `SELECT coalesce(sum(round(amount * 24 / 1000.0)), 0)::bigint AS fee FROM payments\n     WHERE status = 'succeeded' AND (paid_at AT TIME ZONE 'Europe/Moscow')::date = $1`, [day],\n  );"]),
      ],
      wrong: [
        // Процент от итога.
        swap(["rows.reduce((sum, { amount }) => sum + Math.round((amount * 24) / 1000), 0)", "Math.round((paid * 24) / 1000)"]),
        // Комиссию вернули вместе с возвратом.
        swap(["sum + Math.round((amount * 24) / 1000), 0)", "sum + Math.round((amount * 24) / 1000), 0) - Math.round((refunded * 24) / 1000)"]),
        // Хвост отбросили.
        swap(["Math.round((amount * 24)", "Math.trunc((amount * 24)"]),
        // Перевод со счёта вычли из выплаты.
        swap([" AND way = 'service'", ""]),
        // Вычли и те возвраты, что ещё не ушли.
        swap(["status = 'done' AND way = 'service' AND (done_at AT", "way = 'service' AND (coalesce(done_at, '2033-05-14T12:00Z') AT"]),
        // Возвраты забыли.
        swap(["payout: paid - refunded - fee", "payout: paid - fee"]),
      ],
    },
  ],
};
