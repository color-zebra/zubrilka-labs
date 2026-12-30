import { query } from "../../cli/db.mjs";
import { keeper } from "../../cli/http.mjs";
import { limit, until } from "../../cli/measure.mjs";
import {
  allDone, answer, booking, calls, checkout, depositPage, jobs, ledger, moneyProblem, ok, onCall, putRefund, refundsOf, rub, setBank, whileFailing,
} from "../../cli/queues.mjs";
import { sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

/** Где обрывать: слова для человека и место в базе. */
const BREAKS = [
  ["Отметка «квартиру приняли» не записалась", { table: "bookings", event: "UPDATE" }],
  ["Строка о возврате не записалась", { table: "refunds", event: "INSERT" }],
  ["Задание «вернуть залог» не записалось", { table: "jobs", event: "INSERT" }],
  ["База отказала в самом конце, при фиксации транзакции", { table: "bookings", event: "UPDATE", deferred: true }],
];

/** Задание, которое вернёт этот возврат. */
const jobOf = async (refund) => (await jobs()).filter(({ kind, payload }) => kind === "refund" && payload.refundId === refund?.id);

/** Выезд записан целиком или не записан вовсе. Иначе — замечание. */
async function halfDone(id, what) {
  const { checked_out_at: out } = await booking(id);
  const refunds = await refundsOf(id);
  const count = refunds.length ? (await jobOf(refunds[0])).length : 0;
  if (!out && refunds.length === 0 && (await jobs()).length === 0) return null;
  return `  ${what}. А в базе осталась половина: квартиру ${out ? "приняли" : "не приняли"}, строк о возврате — ${refunds.length}, заданий — ${count || (await jobs()).length}. Значит, не всё записано одной транзакцией.`;
}

const page = ({ status, amount }) => `status ${JSON.stringify(status)}, amount ${amount}`;

export default {
  title: "Залог, о котором забыли",
  tasks: [
    {
      file: "checkouts/checkout.ts",
      workers: 0,
      async probe() {
        await setBank({ mode: "молчит" });
        const quick = await checkout(7, 0, { timeout: 8000 });
        if (!ok(quick) || quick.ms > limit(1000)) return [`  Банк молчит. Хозяин нажимает «квартиру принял» и получает ${answer(quick)} через ${(quick.ms / 1000).toFixed(1).replace(".", ",")} с. Ждать банк он не должен.`];
        const [refund] = await refundsOf(7);
        if (!refund) return ["  Хозяин принял квартиру 7, а строки в таблице refunds нет: возвращать нечего."];
        if (refund.amount !== 5000) return [`  Залог по брони 7 — 5 000 ₽, ничего не удержали, а в таблице refunds записано ${rub(refund.amount)}.`];
        const mine = await jobOf(refund);
        if (mine.length !== 1) return [`  Хозяин принял квартиру 7. Заданий «вернуть залог» с номером этого возврата в таблице jobs — ${mine.length}, а должно быть одно.${(await jobs()).length ? " Посмотрите, что лежит в таблице: lab jobs." : ""}`];
        if ((await ledger()).calls.length > 0) return ["  Задание записано, но в банк всё равно позвонил сам сервер. Позвонит и исполнитель, и денег уйдёт вдвое больше."];

        const part = await checkout(8, 1000);
        const [left] = await refundsOf(8);
        if (!ok(part) || left?.amount !== 2000) return [`  Залог по брони 8 — 3 000 ₽, удержали 1 000 ₽. Вернуть надо 2 000 ₽, а в таблице refunds — ${left ? rub(left.amount) : "пусто"}.`];
        const whole = await checkout(9, 10_000);
        if (!ok(whole) || (await refundsOf(9)).length || (await jobs()).length !== 2) return [`  Залог по брони 9 удержали целиком, возвращать нечего. Сервер ответил ${answer(whole)}, а возврат или задание всё равно появились.`];
        const again = await checkout(7, 0);
        if (ok(again) || (await refundsOf(7)).length !== 1) return ["  Хозяин нажал «квартиру принял» второй раз, и сервер снова всё записал. Он должен отказать: квартиру уже приняли."];

        await query("TRUNCATE jobs");
        for (const [i, [what, place]] of BREAKS.entries()) {
          const id = 20 + i;
          const broken = await whileFailing(place, () => checkout(id, 0, { timeout: 8000 }));
          await sleep(200);
          const half = await halfDone(id, what);
          if (half) return [half];
          if (ok(broken)) return [`  ${what}, а хозяину сервер ответил, что всё хорошо.`];
          if (broken.status === 0) return [`  ${what}, и сервер замолчал: ответа не было 8 секунд.`];
        }

        // Сервер убивают, пока выезды идут один за другим: любой миг может оказаться последним.
        for (let round = 0; round < 4; round += 1) {
          const visits = Array.from({ length: 60 }, (_, i) => sleep(i * 4).then(() => checkout(100 + round * 60 + i, 0, { timeout: 3000 })));
          await sleep(60 + round * 45);
          await keeper("POST /restart-server");
          await Promise.all(visits);
          await until(async () => (await keeper("GET /state")).status === "running", 15_000);
        }
        const [{ out, planned }] = await query(
          `SELECT count(*)::integer AS out, count(j.id)::integer AS planned FROM bookings b
           LEFT JOIN refunds r ON r.booking_id = b.id LEFT JOIN jobs j ON (j.payload->>'refundId')::integer = r.id
           WHERE b.id BETWEEN 100 AND 339 AND b.checked_out_at IS NOT NULL`,
        );
        if (out !== planned) return [`  Сервер четыре раза убили, пока хозяева принимали квартиры. Принятых квартир ${out}, а заданий «вернуть залог» ${planned}. Кто-то остался без денег.`];
        return [];
      },
      right: [
        // Задание раньше отметки о выезде: внутри одной транзакции порядок неважен.
        (solution) => solution.replace("    await bookings.setCheckedOut(id, withhold);\n\n", "").replace("    return { id, refund: amount };", "    await bookings.setCheckedOut(id, withhold);\n    return { id, refund: amount };"),
        // Задание пишут своим запросом, без JobsTable.
        swap(["import { JobsTable } from '../jobs/index.ts';\n\n", ""], ["await new JobsTable(tx).add('refund', { refundId });", "await tx.query(\"INSERT INTO jobs (kind, payload) VALUES ('refund', $1)\", [{ refundId }]);"]),
      ],
      wrong: [
        // Задание — после фиксации.
        (solution) => solution
          .replace("  return transaction(async (tx) => {", "  let refundId = 0;\n  const done = await transaction(async (tx) => {")
          .replace("const refundId = await", "refundId = await").replace("      await new JobsTable(tx).add('refund', { refundId });\n", "")
          .replace(/  \}\);\n\}\s*$/, "  });\n  if (refundId) await transaction((tx) => new JobsTable(tx).add('refund', { refundId }));\n  return done;\n}"),
        // У задания своя транзакция.
        swap(["await new JobsTable(tx).add('refund', { refundId });", "await transaction((own) => new JobsTable(own).add('refund', { refundId }));"]),
        // Банк внутри транзакции.
        swap(["await new JobsTable(tx).add('refund', { refundId });", "await this.bank.refund(booking.payment, amount);"]),
        // Звонок «в фоне», без записи.
        swap(["await new JobsTable(tx).add('refund', { refundId });", "this.bank.refund(booking.payment, amount).catch(() => {});"]),
        // И задание, и звонок.
        swap(["await new JobsTable(tx).add('refund', { refundId });", "await new JobsTable(tx).add('refund', { refundId });\n      this.bank.refund(booking.payment, amount).catch(() => {});"]),
        // Ошибку записи задания проглотили.
        swap(["await new JobsTable(tx).add('refund', { refundId });", "await transaction((own) => new JobsTable(own).add('refund', { refundId })).catch(() => {});"]),
        // В задании номер брони вместо номера возврата.
        swap(["add('refund', { refundId })", "add('refund', { refundId: id })"]),
        // Вернуть забыли про удержанное.
        swap(["insert(id, amount)", "insert(id, booking.deposit)"]),
      ],
    },
    {
      file: "jobs/runner.ts",
      async probe() {
        await setBank({ plan: ["отказывает"] });
        const refunds = [await putRefund(7), await putRefund(8, 1000), await putRefund(11)];
        const finished = await allDone();
        const rows = await jobs();
        const { calls: made } = await ledger();
        if (made.length === 0) return ["  В таблице три задания «вернуть залог», а в банк за шесть секунд никто не позвонил."];
        const lost = await moneyProblem(refunds);
        if (lost) return [`  На первый звонок банк ответил ошибкой 500, дальше работал как обычно. Прошло шесть секунд.\n${lost}${rows[0].state === "done" ? " При этом задание отмечено сделанным." : ""}`];
        if (!finished) return [`  Деньги гости получили, а ${rows.filter(({ state }) => state !== "done").length} задания так и не отмечены сделанными: исполнитель возьмёт их снова.`];
        if (!rows.some(({ tries }) => tries > 0)) return ["  Банк один раз отказал, а у задания в колонке tries по-прежнему ноль. Неудачу надо записать: countTry."];
        const unsaid = [];
        for (const { booking: id } of refunds) if ((await refundsOf(id))[0].status !== "returned") unsaid.push(id);
        if (unsaid.length) return [`  Задания сделаны, а в таблице refunds возврат по брони ${unsaid[0]} всё ещё в пути.`];

        // Пока банк думает, дело не сделано.
        const before = made.length;
        await setBank({ hold: true });
        const slow = await putRefund(15);
        if (!(await calls(before + 1)) || !(await onCall())) return ["  Появилось четвёртое задание, а в банк за пять секунд никто не позвонил. Исполнитель должен работать, пока жив процесс."];
        await sleep(150);
        const early = (await jobs()).find(({ id }) => id === slow.jobId);
        if (early.state !== "waiting") return ["  Банк ещё не ответил, а задание уже отмечено сделанным. Погибнет исполнитель в этот миг — и о возврате забудут."];
        await setBank({ hold: false });
        if (!(await allDone())) return ["  Банк ответил, а задание за шесть секунд так и не отмечено сделанным."];

        // Банк отказывает подолгу: одно «не вышло» — ещё не конец.
        await setBank({ mode: "отказывает" });
        const stubborn = await putRefund(19);
        await calls(before + 5);
        await setBank({ mode: "отвечает" });
        await allDone();
        return [await moneyProblem([...refunds, slow, stubborn])];
      },
      right: [
        // Повтор — тем же кругом, но с передышкой.
        swap(["String(error)));\n  }", "String(error)));\n    await sleep(100);\n  }"]),
        // Отказ банка узнают в самом деле, а не в звонке.
        `async step(): Promise<boolean> {
  const job = await transaction((tx) => new JobsTable(tx).next());
  if (!job) return false;
  const error = await this.work(job).then(() => null, (reason) => String(reason));
  await transaction(async (tx) => {
    const jobs = new JobsTable(tx);
    if (error) await jobs.countTry(job.id, error);
    else await jobs.markDone(job.id);
  });
  return true;
}

// bank/bank.ts
async refund(payment: string, amount: number) {
  const answer = await fetch(\`\${process.env.NEIGHBORS_URL}/bank/refunds\`, {
    method: 'POST',
    body: JSON.stringify({ payment, amount }),
    signal: AbortSignal.timeout(BANK_LIMIT),
  });
  return answer.json();
}

// refunds/return-deposit.ts
async run(refundId: number) {
  const refund = await transaction((tx) => new RefundsTable(tx).find(refundId));
  if (!refund) throw new Error('Возврата нет');
  const { id } = await this.bank.refund(refund.payment, refund.amount) as { id?: string };
  if (!id) throw new Error('Банк отказал');
  await transaction((tx) => new RefundsTable(tx).setReturned(refund.id));
}`,
      ],
      wrong: [
        // Отметили до банка.
        (solution) => solution.replace("    await this.work(job);\n    await transaction((tx) => new JobsTable(tx).markDone(job.id));", "    await transaction((tx) => new JobsTable(tx).markDone(job.id));\n    await this.work(job);"),
        // Ошибку проглотили.
        swap(["await this.work(job);", "await this.work(job).catch(() => {});"]),
        // Отказ банка приняли за успех.
        swap(["  if (!answer.ok) throw new Error(`Банк ответил ${answer.status}`);\n", ""]),
        // Неудачу не записали: вертится одно и то же задание.
        swap(["await transaction((tx) => new JobsTable(tx).countTry(job.id, String(error)));", "console.warn(String(error));"]),
        // Сделали, но не отметили.
        swap(["    await transaction((tx) => new JobsTable(tx).markDone(job.id));\n", ""]),
        // Не вышло с первого раза — отметили сделанным.
        swap(["new JobsTable(tx).countTry(job.id, String(error))", "new JobsTable(tx).markDone(job.id)"]),
        // Банк позвали, не дождавшись ответа.
        swap(["await this.work(job);", "void this.work(job).catch(() => {});"]),
      ],
    },
    {
      file: "checkouts/deposit.ts",
      async probe() {
        const wants = async (id, status, amount, when) => {
          const seen = await depositPage(id);
          return seen?.status === status && seen.amount === amount ? null : `  ${when} Страница залога брони ${id} отвечает: ${page(seen ?? {})}. Должно быть ${page({ status, amount })}.`;
        };
        const problems = [await wants(7, "held", 5000, "Хозяин квартиру ещё не принимал.")];
        await setBank({ hold: true });
        const refund = await putRefund(7);
        problems.push(await wants(7, "returning", 5000, "Хозяин принял квартиру, банк ещё не ответил."));
        await onCall();
        problems.push(await wants(7, "returning", 5000, "Исполнитель звонит в банк, ответа ещё нет."));
        if (problems.some(Boolean)) return problems.filter(Boolean).slice(0, 1);

        await setBank({ hold: false, mode: "отказывает" });
        await query("UPDATE refunds SET status = 'returning' WHERE id = $1", [refund.refundId]);
        const late = await putRefund(11, 2000);
        const { calls: made } = await ledger();
        await calls(made.length + 3);
        const refused = await wants(11, "returning", 3000, "Банк отказал уже несколько раз, денег гость не получил.");
        if (refused) return [refused];
        await setBank({ mode: "отвечает" });
        await until(async () => (await refundsOf(11))[0].status === "returned", 8000);
        if ((await refundsOf(11))[0].status !== "returned") {
          // Второе задание ещё не решено: отметим сами, экран от этого не зависит.
          await query("UPDATE refunds SET status = 'returned' WHERE id = $1", [late.refundId]);
        }
        await putRefund(15);
        await query("UPDATE bookings SET withheld = deposit, checked_out_at = now() WHERE id = 16");
        return [
          await wants(11, "returned", 3000, "Банк отдал деньги, возврат отмечен."),
          await wants(16, "kept", 0, "Залог удержали целиком, возвращать нечего."),
        ].filter(Boolean).slice(0, 1);
      },
      right: [
        swap(["  if (refund?.status === 'returned') return { status: 'returned', amount };\n  return { status: 'returning', amount };", "  return { status: refund?.status ?? 'returning', amount };"]),
      ],
      wrong: [
        // «Вернули» сразу, как появилась строка о возврате.
        swap(["refund?.status === 'returned'", "refund"]),
        // Слово верное, а сумма — весь залог.
        swap(["return { status: 'returned', amount };", "return { status: 'returned', amount: booking.deposit };"]),
        // Всегда «возвращаем».
        swap(["  if (refund?.status === 'returned') return { status: 'returned', amount };\n", ""]),
        // Перепутали с удержанным.
        swap(["  if (amount === 0) return { status: 'kept', amount: 0 };\n", ""]),
      ],
    },
  ],
};
