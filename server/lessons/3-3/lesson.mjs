import { query } from "../../cli/db.mjs";
import { get, keeper, post } from "../../cli/http.mjs";
import { until } from "../../cli/measure.mjs";
import {
  allDone, answer, atOnce, calls, depositPage, event, jobs, ledger, moneyProblem, ok, putRefund, received, refundsOf, rub, sendEvent, setBank, whileFailing, worker,
} from "../../cli/queues.mjs";
import { swap } from "../swap.mjs";

const EVERYTHING = "LOCK TABLE refunds, money, seen_events IN ACCESS EXCLUSIVE MODE";
const alive = () => until(async () => (await get("/health", { timeout: 1000 })).status === 200, 15_000);

/** Все порядки, в которых могут прийти три события. */
const ORDERS = [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]];
const NAMES = { accepted: "«принято»", arrived: "«дошли»", bounced: "«вернулись обратно»" };
const story = (refundId, amount) => ({
  1: event(`e${refundId}-1`, refundId, 1, "accepted", amount),
  2: event(`e${refundId}-2`, refundId, 2, "arrived", amount),
  3: event(`e${refundId}-3`, refundId, 3, "bounced", amount),
});

export default {
  title: "Один залог — один возврат",
  tasks: [
    {
      file: "bank/bank.ts",
      workers: 2,
      async probe() {
        // Двум первым банк отдаст деньги и не ответит. Одного из позвонивших к тому же убьют.
        await setBank({ plan: ["поздно", "поздно"] });
        const refunds = [await putRefund(7), await putRefund(11)];
        if (!(await until(async () => (await ledger()).entries.length >= 2, 6000, 30))) return ["  В таблице два задания, а банк за шесть секунд денег не отдал."];
        // Пока возврат ждёт повтора, его строка меняется. Просьба от этого не становится новой.
        await query("UPDATE refunds SET version = version + 1");
        await worker("kill", 1);
        if (!(await allDone(12_000))) return ["  Банк отдал деньги и не ответил. Прошло двенадцать секунд, а задания всё не сделаны."];
        const twice = await moneyProblem(refunds);
        if (twice) return [`  Банк отдал деньги, но ответить не успел, а одного исполнителя тут же убили. Задания взяли снова.\n${twice}${(await ledger()).calls.some(({ key }) => key) ? "" : " Ключа повтора в звонках не было: банк не мог узнать, что это та же просьба."}`];

        // Удержали половину, потом передумали: два возврата по одной брони и на одну и ту же сумму.
        const before = (await ledger()).entries.length;
        await query("UPDATE bookings SET withheld = 5000, checked_out_at = now() WHERE id = 9");
        const first = await putRefund(9, 5000);
        await allDone();
        const again = await post("/bookings/9/release", {});
        if (!ok(again)) return [`  Хозяин передумал удерживать половину залога, а сервер ответил ${answer(again)}.`];
        await calls((await ledger()).calls.length + 1, 2000);
        await allDone();
        const mine = (await ledger()).entries.slice(before).filter(({ payment }) => payment === first.payment);
        if (mine.length !== 2) return [`  По брони 9 два законных возврата по 5 000 ₽: сначала вернули половину залога, потом хозяин отдал и вторую. А банк отдал деньги один раз. Второй возврат он принял за повтор первого: ключ у них одинаковый.`];
        return [];
      },
      right: [
        // Ключ собран иначе, но на возврат он один.
        swap(["`refund-${refundId}`", "`klyuch/deposit/${refundId}/${amount}`"]),
        // Ключ считают из номера: одинаковый вход — одинаковый ключ.
        swap(["`refund-${refundId}`", "Buffer.from(`return:${refundId}`).toString('base64')"]),
      ],
      wrong: [
        // Новый ключ на каждую попытку.
        swap(["`refund-${refundId}`", "crypto.randomUUID()"]),
        // Ключ — время.
        swap(["`refund-${refundId}`", "`refund-${refundId}-${Date.now()}`"]),
        // В ключе то, что у возврата меняется.
        swap(["`refund-${refundId}`", "`refund-${refundId}-${refund.version}`"]),
        // Ключ — номер платежа, то есть бронь.
        swap(["`refund-${refundId}`", "`refund-${payment}`"]),
        // Бронь и сумма: второй возврат на столько же потеряется.
        swap(["`refund-${refundId}`", "`refund-${payment}-${amount}`"]),
        // Ключ помнят в памяти программы.
        (solution) => solution.replace("async run(refundId", "private readonly keys = new Map<number, string>();\n\nasync run(refundId")
          .replace("  const { payment, amount } = refund;", "  const { payment, amount } = refund;\n  if (!this.keys.has(refundId)) this.keys.set(refundId, crypto.randomUUID());")
          .replace("`refund-${refundId}`", "this.keys.get(refundId)!"),
        // Ключ положили в тело, а банк смотрит в заголовок.
        swap(["  headers: { 'Idempotency-Key': key },\n  ", ""], ["JSON.stringify(refund)", "JSON.stringify({ ...refund, key })"]),
      ],
    },
    {
      file: "bank-events/seen.table.ts",
      workers: 0,
      async probe() {
        const one = await putRefund(7);
        const arrived = event("ev-1", one.refundId, 2, "arrived", one.amount);
        const both = await atOnce(EVERYTHING, [() => sendEvent(arrived), () => sendEvent(arrived)]);
        const wrong = async () => {
          const sum = await received(one.refundId);
          return sum === one.amount ? null : `Гость получил ${rub(one.amount)}, а у «Ключа» записано ${rub(sum)}.`;
        };
        const twice = await wrong();
        if (twice) return [`  Банк прислал событие «деньги дошли» дважды, оба раза в один миг. ${twice}`];
        const refused = both.find((reply) => !ok(reply));
        if (refused) return [`  Банк прислал одно событие дважды в один миг. Деньги записаны верно, но на второе сервер ответил ${answer(refused)}. Для банка это «не доставлено», и он пришлёт его снова. Повтор — не ошибка, на него отвечают 200.`];

        // Сбой между отметкой и делом: деньги не записались.
        const two = await putRefund(8);
        const second = event("ev-2", two.refundId, 2, "arrived", two.amount);
        const broken = await whileFailing({ table: "money", event: "INSERT" }, () => sendEvent(second));
        if (ok(broken)) return ["  Строка о деньгах не записалась, а банку сервер ответил 200. Банк решит, что всё хорошо, и больше это событие не пришлёт."];
        const retry = await sendEvent(second);
        if (!ok(retry)) return [`  Событие не записалось из-за сбоя, банк прислал его снова, а сервер ответил ${answer(retry)}.`];
        if ((await received(two.refundId)) !== two.amount) return [`  Строка о деньгах не записалась из-за сбоя. Банк прислал событие снова, сервер ответил 200, а у «Ключа» записано ${rub(await received(two.refundId))} вместо ${rub(two.amount)}. Номер события остался в журнале, хотя дело не сделано: отметка и дело — не в одной транзакции.`];

        // Память программы не переживёт перезапуска.
        await keeper("POST /restart-server");
        await alive();
        const late = await sendEvent(arrived);
        const after = await wrong();
        if (after) return [`  Сервер перезапустили, и банк прислал старое событие ещё раз. ${after} Номера событий нельзя держать в памяти.`];
        if (!ok(late)) return [`  На событие, которое уже обработано, сервер ответил ${answer(late)}. Банк решит, что оно не дошло, и будет слать его снова и снова.`];

        // Другое событие о том же возврате — не повтор.
        await sendEvent(event("ev-3", one.refundId, 3, "bounced", one.amount));
        const back = await received(one.refundId);
        return back === 0 ? [] : [`  Деньги дошли, а потом вернулись обратно: это два разных события одного возврата. У «Ключа» должно выйти ноль, а записано ${rub(back)}.`];
      },
      right: [
        // Отметка последней строкой: в той же транзакции порядок неважен. Повтор узнают по нарушенной уникальности и откату.
        `async mark(eventId: string): Promise<boolean> {
  const { rows } = await this.tx.query(
    'INSERT INTO seen_events (id) VALUES ($1) ON CONFLICT (id) DO NOTHING RETURNING id',
    [eventId],
  );
  return rows.length > 0;
}`,
      ],
      wrong: [
        // Сначала посмотрели, потом записали.
        `async mark(eventId: string): Promise<boolean> {
  const { rows } = await this.tx.query('SELECT id FROM seen_events WHERE id = $1', [eventId]);
  if (rows.length > 0) return false;
  await this.tx.query('INSERT INTO seen_events (id) VALUES ($1)', [eventId]);
  return true;
}`,
        // Отметка в своей транзакции.
        swap(["    const isNew = await new SeenTable(tx).mark(event.id);", "    const isNew = await transaction((own) => new SeenTable(own).mark(event.id));"]),
        // Номера в памяти.
        `private static readonly seen = new Set<string>();

async mark(eventId: string): Promise<boolean> {
  if (SeenTable.seen.has(eventId)) return false;
  SeenTable.seen.add(eventId);
  return true;
}`,
        // На повтор отвечают ошибкой.
        swap(["    if (!isNew) return;", "    if (!isNew) throw new Error('Это событие уже было');"]),
        // Помнят не событие, а возврат.
        swap(["mark(event.id)", "mark(String(refundId))"]),
        // Отметили, а повтор не остановили.
        swap(["    if (!isNew) return;\n", ""]),
        // Ошибку записи проглотили и ответили 200.
        swap(["  await transaction(async (tx) => {", "  await Promise.resolve().then(() => transaction(async (tx) => {"], ["await money.add(refundId, amount);\n  });", "await money.add(refundId, amount);\n  })).catch(() => {});"]),
      ],
    },
    {
      file: "refunds/refunds.table.ts",
      workers: 0,
      async probe() {
        for (const [i, order] of ORDERS.entries()) {
          const refund = await putRefund(20 + i);
          const events = story(refund.refundId, refund.amount);
          for (const n of order) {
            const reply = await sendEvent(events[n]);
            if (!ok(reply)) return [`  События пришли в порядке ${order.map((k) => NAMES[events[k].type]).join(", ")}. На ${NAMES[events[n].type]} сервер ответил ${answer(reply)}. Старое событие — не ошибка, банк должен получить 200.`];
          }
          const said = order.map((k) => NAMES[events[k].type]).join(", ");
          const { status } = await depositPage(20 + i);
          if (status !== "bounced") return [`  События пришли в порядке ${said}. Последним с возвратом случилось «вернулись обратно», а гость видит status ${JSON.stringify(status)}.`];
          const sum = await received(refund.refundId);
          if (sum !== 0) return [`  События пришли в порядке ${said}. Статус верный, а деньги нет: они ушли и вернулись, в сумме должен выйти ноль, а у «Ключа» вышло ${rub(Math.abs(sum))}. Старое событие не меняет статус, но деньги в нём настоящие.`];
        }
        // Два события в один миг, и новое пришло первым.
        const refund = await putRefund(30);
        const events = story(refund.refundId, refund.amount);
        const replies = await atOnce(`SELECT id FROM refunds WHERE id = ${refund.refundId} FOR UPDATE`, [() => sendEvent(events[2]), () => sendEvent(events[1])]);
        const failed = replies.find((reply) => !ok(reply));
        if (failed) return [`  Два события об одном возврате пришли в один миг, и на одно из них сервер ответил ${answer(failed)}.`];
        const { status } = await depositPage(30);
        return status === "returned" ? [] : [`  События «дошли» и «принято» пришли в один миг, и старое записалось поверх нового: гость видит status ${JSON.stringify(status)}. Номер прочитали раньше, чем записали, а между ними вклинилось другое событие.`];
      },
      right: [
        // Запереть строку, сравнить, записать.
        swap(["  await this.tx.query(\n    `UPDATE refunds SET status = $2, version = $3\n     WHERE id = $1 AND version < $3`,", "  const { rows: [row] } = await this.tx.query('SELECT version FROM refunds WHERE id = $1 FOR UPDATE', [id]);\n  if (!row || row.version >= version) return;\n  await this.tx.query(\n    `UPDATE refunds SET status = $2, version = $3\n     WHERE id = $1`,"]),
      ],
      wrong: [
        // Кто пришёл последним, тот и прав.
        swap([" AND version < $3", ""]),
        // После «дошли» не принимают ничего.
        swap([" AND version < $3", " AND status <> 'returned' AND $3 > 0"]),
        // Старое событие отбросили целиком, вместе с деньгами.
        `// refunds/refunds.table.ts
async setStatus(id: number, status: RefundStatus, version: number) {
  const { rowCount } = await this.tx.query(
    \`UPDATE refunds SET status = $2, version = $3
     WHERE id = $1 AND version < $3\`,
    [id, status, version],
  );
  return rowCount === 1;
}

// bank-events/accept.ts
async run(event: BankEvent) {
  const { refundId, type, amount, version } = event;
  await transaction(async (tx) => {
    if (!(await new SeenTable(tx).mark(event.id))) return;
    if (!(await new RefundsTable(tx).setStatus(refundId, STATUS[type], version))) return;
    const money = new MoneyTable(tx);
    if (type === 'arrived') await money.add(refundId, -amount);
    if (type === 'bounced') await money.add(refundId, amount);
  });
}`,
        // Прочитали номер, сравнили и записали без замка.
        swap(["  await this.tx.query(\n    `UPDATE refunds SET status = $2, version = $3\n     WHERE id = $1 AND version < $3`,", "  const { rows: [row] } = await this.tx.query('SELECT version FROM refunds WHERE id = $1', [id]);\n  if (!row || row.version >= version) return;\n  await this.tx.query(\n    `UPDATE refunds SET status = $2, version = $3\n     WHERE id = $1`,"]),
        // Номер сравнили, а новый не запомнили.
        swap(["SET status = $2, version = $3", "SET status = $2"]),
        // На старое отвечают ошибкой.
        swap(["  await this.tx.query(", "  const { rowCount } = await this.tx.query("], ["    [id, status, version],\n  );", "    [id, status, version],\n  );\n  if (!rowCount) throw new Error('Событие устарело');"]),
      ],
    },
  ],
};
