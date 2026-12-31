import { signature } from "../../app/pay-sign.mjs";
import {
  BOOKING, bookingOf, bookingTurns, cancelBooking, casesOf, comeBack, eventAbout, goPay, ok, PAYMENT, paymentOf, pressPay, book, said, service, serviceBook, settle, tell,
} from "../../cli/shop.mjs";
import { until } from "../../cli/measure.mjs";
import { sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

/** Замечание, если бронь не такая, как ждали. */
async function bookingIs(id, wanted, story) {
  const { status } = await bookingOf(id);
  return status === wanted ? null : `  ${story} Бронь ${BOOKING[status]}, а должна быть ${BOOKING[wanted]}.`;
}

export default {
  title: "Спасибо, оплачено",
  tasks: [
    {
      file: "payments/thanks.ts",
      async probe() {
        // Честный: заплатил и вернулся раньше, чем пришло сообщение.
        await service("set", { messageDelay: 800 });
        const honest = await goPay(1, 1);
        await settle(honest.serviceId, "succeeded", true);
        const early = await comeBack(honest.id);
        if (early.state !== "waiting") return [`  Гостья заплатила и вернулась на сайт, а сообщение от сервиса ещё в дороге. Страница говорит: «${early.text}» Ждали: «Ждём ответа банка…»`];
        const soon = await bookingIs(honest.booking.id, "waiting", "Гостья вернулась на сайт, а сообщения от сервиса ещё нет.");
        if (soon) return [soon];
        if (!(await bookingTurns(honest.booking.id, "confirmed"))) return ["  Гостья заплатила, сообщение от сервиса пришло, а бронь через пять секунд так и ждёт оплаты."];
        const later = await comeBack(honest.id);
        if (later.state !== "succeeded") return [`  Гостья заплатила, бронь подтверждена, а страница говорит: «${later.text}» Ждали: «Спасибо, оплачено…»`];
        await service("set", { messageDelay: 100 });

        // Открыл «Спасибо», не заплатив.
        const cheat = await goPay(2, 2);
        const free = await comeBack(cheat.id);
        const gift = await bookingIs(cheat.booking.id, "waiting", "Гость не заплатил и сам открыл страницу /thanks.");
        if (gift) return [gift];
        if (free.state !== "waiting") return [`  Гость не заплатил и сам открыл страницу /thanks. Она говорит: «${free.text}» Ждали: «Ждём ответа банка…»`];

        // Банк отказал, а вернули на ту же страницу.
        const poor = await goPay(3, 3);
        await settle(poor.serviceId, "failed");
        const refused = await comeBack(poor.id);
        const lucky = await bookingIs(poor.booking.id, "waiting", "Банк отказал, и гость вернулся на сайт.");
        if (lucky) return [lucky];
        if (refused.state !== "failed") return [`  Банк отказал, а страница говорит: «${refused.text}» Ждали: «Оплата не прошла…»`];

        // Заплатил и закрыл вкладку.
        const closed = await goPay(4, 4);
        await settle(closed.serviceId);
        if (!(await bookingTurns(closed.booking.id, "confirmed", 3000))) return ["  Гость заплатил и закрыл вкладку: на сайт он не возвращался. Сообщение от сервиса пришло, а бронь не подтверждена."];

        // Деньги пришли, а бронь уже сняли.
        const late = await goPay(5, 5);
        await cancelBooking(late.booking.id);
        await settle(late.serviceId);
        await until(async () => (await paymentOf(late.id)).status === "succeeded", 2000);
        const orphan = await comeBack(late.id);
        if (orphan.state !== "orphaned") return [`  Бронь сняли, и после этого пришли деньги. Страница говорит: «${orphan.text}» Ждали: «Деньги получены, но бронь уже снята…»`];
        return [];
      },
      right: [
        // Решает по брони, а не по платежу.
        swap(["  if (payment.status === 'succeeded' && booking?.status !== 'confirmed') return 'orphaned';\n  return payment.status;", "  if (payment.status !== 'succeeded') return payment.status;\n  return booking?.status === 'confirmed' ? 'succeeded' : 'orphaned';"]),
      ],
      wrong: [
        // Подтверждают по возвращению, как в январе.
        swap(["  if (!payment) throw new Refusal(404, 'Такого платежа нет');\n", "  if (!payment) throw new Refusal(404, 'Такого платежа нет');\n  await new BookingsTable(tx).confirm(payment.booking_id);\n"]),
        // «Ждём» показывают как отказ.
        swap(["  return payment.status;", "  return payment.status === 'succeeded' ? 'succeeded' : 'failed';"]),
        // Забыли, что деньги могут прийти к снятой брони.
        swap(["  if (payment.status === 'succeeded' && booking?.status !== 'confirmed') return 'orphaned';\n", ""]),
        // Страница честная, а бронь никто не подтверждает.
        swap(["  await new BookingsTable(tx).confirm(payment.booking_id);\n", ""]),
        // Подтверждают при любом сообщении и при возвращении заплатившего: закрытая вкладка снова без брони.
        swap(["  return payment.status;", "  if (payment.status === 'succeeded') await new BookingsTable(tx).confirm(payment.booking_id);\n  return payment.status;"], ["  await payments.markSucceeded(payment.id);\n  await new BookingsTable(tx).confirm(payment.booking_id);", "  await payments.markSucceeded(payment.id);"], ["!== 'confirmed') return", "=== 'cancelled') return"]),
      ],
    },
    {
      file: "payments/is-genuine.ts",
      async probe() {
        // Честный: сообщение приходит от самого сервиса, с русскими буквами и лишним пробелом.
        const honest = await goPay(1, 1);
        await settle(honest.serviceId, "succeeded", true);
        if (!(await bookingTurns(honest.booking.id, "confirmed"))) {
          const { tries } = (await serviceBook()).messages[0] ?? { tries: [] };
          return [`  Сервис прислал настоящее сообщение, с русскими буквами и пробелом после скобки, и получил ответ ${tries[0]?.status || "«не дождался»"}. Ждали 200. Подпись считают по телу, как оно пришло.`];
        }

        const target = await goPay(2, 2);
        const event = eventAbout(target);
        const real = JSON.stringify(event);
        const [time, print] = signature(real).split(",");
        const TRICKS = [
          ["Сообщение пришло без подписи", { header: "" }],
          ["Вместо подписи прислали бессмыслицу", { header: "zdrastvuyte" }],
          ["Сообщение подписали чужим секретом", { raw: real, header: signature(real, { secret: "drugoi-sekret" }) }],
          ["Взяли настоящее сообщение и поменяли в нём один знак", { raw: real.replace("Дарья", "Марья"), header: signature(real) }],
          ["Прислали настоящее сообщение, подписанное месяц назад", { raw: real, header: signature(real, { at: Date.now() - 30 * 24 * 3600_000 }) }],
          ["Взяли сообщение месячной давности и вписали в подпись сегодняшнее время", { raw: real, header: `${time},${signature(real, { at: Date.now() - 30 * 24 * 3600_000 }).split(",")[1]}` }],
          ["Из подписи выбросили время", { raw: real, header: print }],
          ["Прислали подпись короче настоящей", { raw: real, header: `${time},v1=5addc2` }],
          ["Прислали подпись нужной длины, но выдуманную", { raw: real, header: `${time},v1=${"ab".repeat(32)}` }],
        ];
        for (const [story, how] of TRICKS) {
          const reply = await tell(event, how);
          if (ok(reply)) return [`  ${story}, и сервер ответил ${said(reply)}. ${(await bookingOf(target.booking.id)).status === "confirmed" ? "Бронь подтверждена без денег." : "Такое сообщение надо отвергнуть."}`];
          if (reply.status === 0 || reply.status >= 500) return [`  ${story}, и сервер сломался: ${said(reply)}. Ждали спокойный отказ, 401. На ошибку 500 платёжный сервис присылал бы сообщение снова целые сутки.`];
          const { status } = await bookingOf(target.booking.id);
          if (status !== "waiting") return [`  ${story}. Сервер ответил ${said(reply)}, но бронь подтвердил.`];
        }

        // Настоящее по-прежнему проходит.
        const reply = await tell(event);
        if (!ok(reply)) return [`  После десятка подделок пришло настоящее сообщение, и сервер ответил ${said(reply)}. Ждали 200.`];
        return [];
      },
      right: [
        // Сравнивают строки, а не байты, но так же осторожно.
        swap([".digest();\n  const theirs = Buffer.from(v1 ?? '', 'hex');", ".digest('hex');\n  const theirs = v1 ?? '';"], ["timingSafeEqual(ours, theirs)", "timingSafeEqual(Buffer.from(ours), Buffer.from(theirs))"]),
        // Тело склеивают со временем заранее.
        swap([".update(`${t}.`).update(raw)", ".update(Buffer.concat([Buffer.from(`${t}.`), raw]))"]),
      ],
      wrong: [
        // Подпись по пересобранному JSON.
        swap([".update(raw)", ".update(JSON.stringify(JSON.parse(raw.toString())))"]),
        // Времени не смотрят.
        swap(["  if (!(age <= 300)) return false;\n", ""]),
        // Длину не сверили: сравнение падает.
        swap(["ours.length === theirs.length && ", ""]),
        // Сверили только длину.
        swap(["ours.length === theirs.length && timingSafeEqual(ours, theirs)", "ours.length === theirs.length"]),
        // Нет времени — нет и проверки: «не число» не больше трёхсот.
        swap(["if (!(age <= 300)) return false;", "if (age > 300) return false;"], ["update(`${t}.`)", "update(t ? `${t}.` : '')"], ["return ours.length", "if (!t) return Boolean(v1);\n  return ours.length"]),
      ],
    },
    {
      file: "payments/on-paid.ts",
      async probe() {
        // Честный: обычная оплата и повторы того же сообщения.
        const honest = await goPay(1, 1);
        const message = eventAbout(honest);
        for (const [n, times] of [[1, "Пришло сообщение об оплате"], [2, "То же сообщение пришло второй раз"], [3, "То же сообщение пришло третий раз"]]) {
          const reply = await tell(message);
          if (!ok(reply)) return [`  ${times}, и сервер ответил ${said(reply)}. Ждали 200: иначе сервис пришлёт его снова.`];
          const wrong = await bookingIs(honest.booking.id, "confirmed", `Гостья заплатила ровно ${honest.booking.total / 100} ₽. ${times}.`);
          if (wrong) return [wrong];
          const cases = await casesOf(honest.id);
          if (cases.length) return [`  Гостья заплатила сколько надо. ${times}, и у поддержки появилось дело: «${cases[0].reason}». ${n > 1 ? "Повтор — обычное дело, разбирать тут нечего." : "Разбирать тут нечего."}`];
        }

        // Поменял сумму в браузере и честно заплатил рубль.
        const cheap = await book(2, 2);
        const pressed = await pressPay(cheap, { amount: 100 });
        if (pressed.status >= 500 || pressed.status === 0) return [`  Гость поменял в браузере сумму на один рубль, и сервер сломался: ${said(pressed)}.`];
        if (ok(pressed)) {
          const serviceId = pressed.body.page.split("/").at(-1);
          await settle(serviceId);
          await sleep(300);
          const { amount } = (await serviceBook()).payments.find(({ id }) => id === serviceId);
          const { status } = await bookingOf(cheap.id);
          if (status === "confirmed" && amount !== `${cheap.total / 100}.00`) return [`  Гость поменял в браузере ${cheap.total / 100} ₽ на 1 ₽, заплатил ${Number(amount)} ₽ и получил подтверждённую бронь.`];
          if (status !== "confirmed" && !(await casesOf(pressed.body.payment)).length) return [`  Гость поменял в браузере сумму и заплатил ${Number(amount)} ₽. Брони он не получил, но и дела у поддержки нет: деньги взяли и промолчали.`];
        }

        // Сообщение настоящее, а сумма в нём другая.
        const other = await goPay(3, 3);
        const less = await tell(eventAbout(other, "succeeded", { amount: "1.00" }));
        if (!ok(less)) return [`  Сервис сообщил об оплате на 1 ₽ вместо ${other.booking.total / 100} ₽, и сервер ответил ${said(less)}. Сервис будет присылать это сообщение сутки, а сумма от этого не изменится. Ждали 200 и дело для поддержки.`];
        const paidLess = await bookingIs(other.booking.id, "waiting", `Сервис сообщил об оплате на 1 ₽, а поездка стоит ${other.booking.total / 100} ₽.`);
        if (paidLess) return [paidLess];
        if (!(await casesOf(other.id)).length) return ["  Сервис сообщил об оплате на 1 ₽ вместо полной цены. Бронь не подтверждена, это верно. Но дела для поддержки нет, и о странных деньгах никто не узнает."];

        // Платёж не наш.
        const alien = await tell(eventAbout({ ...honest, id: "p-999999", serviceId: "pay_chuzhoi" }));
        if (!ok(alien)) return [`  Пришло сообщение о платеже p-999999, которого у нас нет, и сервер ответил ${said(alien)}. Повторять его бесполезно. Ждали 200 и дело для поддержки.`];
        if (!(await casesOf("p-999999")).length) return ["  Пришло сообщение о платеже p-999999, которого у нас нет. Сервер ответил 200 и промолчал. А вдруг это чьи-то деньги? Ждали дело для поддержки."];

        // Бронь уже сняли.
        const late = await goPay(4, 4);
        await cancelBooking(late.booking.id);
        const orphan = await tell(eventAbout(late));
        if (!ok(orphan)) return [`  Бронь сняли, потом пришло сообщение об оплате, и сервер ответил ${said(orphan)}. Ждали 200 и дело для поддержки.`];
        const alive = await bookingIs(late.booking.id, "cancelled", "Бронь сняли, потом пришло сообщение об оплате.");
        if (alive) return [alive];
        const { status } = await paymentOf(late.id);
        if (status !== "succeeded") return [`  Бронь сняли, потом пришли деньги. Платёж у нас записан как «${PAYMENT[status]}», а деньги-то взяли.`];
        if (!(await casesOf(late.id)).length) return ["  Бронь сняли, потом пришли деньги. Сервер ответил 200 и промолчал: деньги у нас, брони нет, и никто об этом не знает."];
        return [];
      },
      right: [
        // Сумму в форме не чинят, но сверяют с ценой брони, а не с тем, что прислала страница.
        swap(["payment?.status !== 'waiting' || toKopecks(event.amount) !== payment.amount", "payment?.status !== 'waiting' || toKopecks(event.amount) !== (await new BookingsTable(tx).find(payment.booking_id))?.total"], ["=> booking.total;", "=> Number(_form.amount);"]),
      ],
      wrong: [
        // Подписи поверили, сумму не сверили.
        swap([" || toKopecks(event.amount) !== payment.amount", ""]),
        // Рубли сравнили с копейками.
        swap(["toKopecks(event.amount)", "Number(event.amount)"]),
        // Снятая бронь: ответили «принято» и промолчали.
        swap(["  else await openCase(tx, payment.id, 'Деньги есть, брони для них нет');\n", ""]),
        // Повтор сочли подозрительным.
        swap(["  if (payment?.status === 'succeeded') return;\n", ""]),
        // Не сошлось — ошибка: сервис повторяет сутки.
        swap(["return openCase(tx, event.order, 'Сообщение об оплате не сходится с нашей записью');", "throw new Error('Не сходится');"]),
        // Сверяют с суммой, которую прислал браузер.
        swap(["=> booking.total;", "=> Number(_form.amount);"]),
        // Чужой платёж просто пропускают.
        swap(["  if (payment?.status === 'succeeded') return;", "  if (!payment || payment.status === 'succeeded') return;"]),
        // Снятую бронь оживили, не глядя.
        swap(["  if (booking.status === 'waiting') await bookings.confirm(booking.id);\n  else await", "  await tx.query(\"UPDATE bookings SET status = 'confirmed' WHERE id = $1\", [booking.id]);\n  if (booking.status !== 'waiting') await"]),
      ],
    },
  ],
};
