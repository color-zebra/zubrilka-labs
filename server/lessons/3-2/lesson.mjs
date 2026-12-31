import { query } from "../../cli/db.mjs";
import { keeper } from "../../cli/http.mjs";
import { until } from "../../cli/measure.mjs";
import {
  ageJobs, allDone, burst, calls, jobs, ledger, moneyProblem, onCall, openTransactions, putRefund, setBank, takeAway, worker,
} from "../../cli/queues.mjs";
import { sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

const jobRow = async (id) => (await jobs()).find((job) => job.id === id);
const callsOf = async (payment) => (await ledger()).calls.filter((call) => call.payment === payment).length;
const range = (from, count) => Array.from({ length: count }, (_, i) => from + i);
const seconds = (ms) => (ms / 1000).toFixed(1).replace(".", ",");

/** Опоздавший пишет в задание, которое взял уже другой. */
async function lateWrite(id, reply, said) {
  // Банк думает полсекунды: за это время задание успеют взять у первого, даже если машина занята.
  await setBank({ hold: true, delay: 500, plan: [reply] });
  const before = (await ledger()).calls.length;
  const refund = await putRefund(id);
  if (!(await calls(before + 1))) return "  Появилось новое задание, а в банк за пять секунд никто не позвонил.";
  await takeAway(refund.jobId, () => setBank({ hold: false }));
  await setBank({ delay: 100 });
  await sleep(300);
  const { state, tries, taken_until: taken } = await jobRow(refund.jobId);
  await query("UPDATE jobs SET state = 'done' WHERE id = $1", [refund.jobId]);
  if (state === "waiting" && tries === 0 && taken) return null;
  return `  Исполнитель отпустил задание по сроку, и его взял другой: номер взятия вырос на единицу. Тут первый дождался банка и записал своё «${said}». Запись прошла, хотя задание уже не его: ${state === "waiting" ? "отметка «взято до» снята, и задание возьмёт третий" : "оно отмечено сделанным, а другой ещё работает"}.`;
}

export default {
  title: "Убитый на полуслове",
  tasks: [
    {
      file: "jobs/jobs.table.ts",
      workers: 2,
      async probe() {
        await ageJobs();
        await setBank({ hold: true, delay: 20 });
        const refunds = await burst(range(100, 30), 2);
        const began = Date.now();
        if (!(await onCall(2))) return ["  В таблице тридцать заданий, исполнителей двое, а в банк за пять секунд не позвонили двое сразу."];
        await sleep(200);
        const open = await openTransactions();
        if (open) return [`  Банк думает, а у исполнителей открыты транзакции: ${open}. Пока он молчит, соединения с базой заняты ничем.`];
        const taken = (await jobs()).filter(({ taken_until: until }) => until).length;
        if (taken > 2) return [`  Исполнителей двое, на звонке — двое, а взятыми отмечено заданий: ${taken}. Лишние никто не делает, но и взять их нельзя, пока не выйдет срок.`];
        const [one, two] = (await ledger()).calls;
        if (one.payment === two.payment) return ["  Два исполнителя заглянули в таблицу в один миг, и оба позвонили в банк об одном и том же возврате. Одно задание взяли двое."];
        await setBank({ hold: false });
        // Машина бывает медленной. Если мы сами продержали звонок дольше срока, второй звонок по этим двум возвратам законный.
        const excused = Date.now() - began > 1500 ? [one.payment, two.payment] : [];
        if (!(await allDone(9000))) return [`  Прошло девять секунд, а из тридцати заданий не сделано ${(await jobs()).filter(({ state }) => state !== "done").length}.`];
        for (const { payment, booking } of refunds) {
          const count = await callsOf(payment);
          if (count !== 1 && !excused.includes(payment)) return [`  О возврате по брони ${booking} в банк звонили ${count} раза, хотя никто не падал. Одно задание взяли двое.`];
        }

        // Одного убивают посреди звонка. Второй жив и должен доделать за ним.
        await setBank({ hold: true });
        const last = [await putRefund(200), await putRefund(201)];
        if (!(await onCall(2))) return ["  Появились ещё два задания, а позвонил в банк только один исполнитель."];
        await worker("kill", 1);
        await setBank({ hold: false });
        const killed = Date.now();
        if (!(await allDone(7000))) return [`  Исполнителя убили посреди звонка в банк. Второй жив, прошло ${seconds(Date.now() - killed)} с, а задание погибшего так никто и не взял: отметка есть, а срока у неё нет или его не проверяют.`];
        return [await moneyProblem([...refunds.filter(({ payment }) => !excused.includes(payment)), ...last])];
      },
      right: [
        // Взять можно и двумя запросами, если строка между ними заперта.
        (solution) => solution.replace(/  const \{ rows \} = await this\.tx\.query\(\n    `UPDATE jobs SET taken_until[\s\S]*?  return rows\[0\];/, `  const { rows: [job] } = await this.tx.query(
    \`SELECT id, kind, payload, tries FROM jobs
     WHERE state = 'waiting' AND (taken_until IS NULL OR taken_until < now())
     ORDER BY tries, id LIMIT 1 FOR UPDATE SKIP LOCKED\`,
  );
  if (!job) return undefined;
  await this.tx.query('UPDATE jobs SET taken_until = now() + make_interval(secs => $2) WHERE id = $1', [job.id, TAKE_SECONDS]);
  return job;`),
        // Одно задание — одно равенство: подзапрос с LIMIT 1 считается один раз.
        swap(["id = ANY(ARRAY(", "id = (("]),
        // После неудачи отметку не сняли: задание подождёт до срока.
        swap(["last_error = $2, taken_until = NULL", "last_error = $2"]),
      ],
      wrong: [
        // Взято навсегда.
        swap(["now() + make_interval(secs => $1)", "'infinity'::timestamptz + make_interval(secs => $1)"]),
        // Срок пишут, но не смотрят на него.
        swap(["AND (taken_until IS NULL OR taken_until < now())", "AND taken_until IS NULL"]),
        // Отметка поставлена, а звонок остался внутри транзакции.
        swap(["  const job = await transaction((tx) => new JobsTable(tx).next());\n  if (!job) return false;\n  try {\n    await this.work(job);\n    await transaction((tx) => new JobsTable(tx).markDone(job.id));\n  } catch (error) {\n    await transaction((tx) => new JobsTable(tx).countTry(job.id, String(error)));\n  }\n  return true;", "  return transaction(async (tx) => {\n    const jobs = new JobsTable(tx);\n    const job = await jobs.next();\n    if (!job) return false;\n    try {\n      await this.work(job);\n      await jobs.markDone(job.id);\n    } catch (error) {\n      await jobs.countTry(job.id, String(error));\n    }\n    return true;\n  });"]),
        // IN вместо массива: на пожившей таблице берёт лишнее.
        swap(["id = ANY(ARRAY(", "id IN (("]),
        // Прочитали и пометили без замка: двое берут одно.
        (solution) => solution.replace(/  const \{ rows \} = await this\.tx\.query\(\n    `UPDATE jobs SET taken_until[\s\S]*?  return rows\[0\];/, `  const { rows: [job] } = await this.tx.query(
    \`SELECT id, kind, payload, tries FROM jobs
     WHERE state = 'waiting' AND (taken_until IS NULL OR taken_until < now())
     ORDER BY tries, id LIMIT 1\`,
  );
  if (!job) return undefined;
  await this.tx.query('UPDATE jobs SET taken_until = now() + make_interval(secs => $2) WHERE id = $1', [job.id, TAKE_SECONDS]);
  return job;`),
        // Транзакции короткие, а отметки нет.
        `async next(): Promise<Job | undefined> {
  const { rows } = await this.tx.query(
    \`SELECT id, kind, payload, tries FROM jobs
     WHERE state = 'waiting'
     ORDER BY tries, id
     LIMIT 1
     FOR UPDATE SKIP LOCKED\`,
  );
  return rows[0];
}`,
      ],
    },
    {
      file: "jobs/runner.ts",
      workers: 2,
      async probe() {
        await setBank({ delay: 4000 });
        const refunds = [await putRefund(7), await putRefund(8)];
        if (!(await onCall(2))) return ["  В таблице два задания, а двое исполнителей за пять секунд в банк не позвонили."];
        const began = Date.now();
        // Срок — две секунды, банк думает четыре. Чужое задание никто трогать не должен.
        // Сколько самое меньшее оставалось до конца срока. Продлевать в последний миг нельзя: любая заминка — и задание уйдёт.
        let left = Infinity;
        while (Date.now() - began < 3300) {
          const rows = await query("SELECT coalesce(extract(epoch FROM taken_until - clock_timestamp()), -1)::float8 AS left FROM jobs");
          left = Math.min(left, ...rows.map((row) => row.left));
          await sleep(50);
        }
        const { calls: made } = await ledger();
        if (made.length > 2) return [`  Банк думает четыре секунды, срок «взято до» — две. Прошло ${seconds(Date.now() - began)} с, заданий два, а звонков в банк уже ${made.length}: срок вышел, и за живым исполнителем пришёл второй.`];
        if (left <= 0) return ["  Исполнители ещё ждут банк, а срок «взято до» у задания уже вышел. Появись третий исполнитель, он взял бы его."];
        if (left < 0.3) return [`  Срок «взято до» продлевают в последний миг: оставалось ${seconds(left * 1000)} с. Стоит базе или программе чуть задержаться, и задание возьмёт другой. Продлевайте заметно раньше.`];
        await worker("kill", 1);
        await setBank({ delay: 50 });
        const killed = Date.now();
        if (!(await until(async () => (await ledger()).calls.length >= 3, 4500))) return [`  Исполнителя убили посреди звонка, и за ${seconds(Date.now() - killed)} с его задание никто не взял. Срок «взято до» должен остаться коротким: после гибели исполнителя столько и ждут.`];
        if (!(await allDone())) return ["  Оба звонка закончились, а задания так и не отмечены сделанными."];

        // Банк замолчал совсем: продлевать можно, пока идёт дело, а не вечно.
        await setBank({ mode: "молчит" });
        const mute = await putRefund(11);
        await calls(4);
        await setBank({ mode: "отвечает" });
        if (!(await allDone(9000))) return ["  Банк взял трубку и замолчал. Прошло девять секунд, исполнитель всё висит на этом звонке и всё продлевает срок. У самого звонка тоже должен быть предел."];
        return [await moneyProblem([...refunds, mute])];
      },
      right: [
        // Не таймер, а отдельный круг, который живёт, пока идёт дело.
        `async step(): Promise<boolean> {
  const job = await transaction((tx) => new JobsTable(tx).next());
  if (!job) return false;
  let going = true;
  const keep = async () => {
    while (going) {
      await sleep(500);
      if (going) await transaction((tx) => new JobsTable(tx).prolong(job.id)).catch(() => {});
    }
  };
  void keep();
  try {
    await this.work(job);
    going = false;
    await transaction((tx) => new JobsTable(tx).markDone(job.id));
  } catch (error) {
    going = false;
    await transaction((tx) => new JobsTable(tx).countTry(job.id, String(error)));
  }
  return true;
}`,
      ],
      wrong: [
        // Срок просто увеличили.
        `// times.ts
export const TAKE_SECONDS = 60;

// jobs/runner.ts
async step(): Promise<boolean> {
  const job = await transaction((tx) => new JobsTable(tx).next());
  if (!job) return false;
  try {
    await this.work(job);
    await transaction((tx) => new JobsTable(tx).markDone(job.id));
  } catch (error) {
    await transaction((tx) => new JobsTable(tx).countTry(job.id, String(error)));
  }
  return true;
}`,
        // Продлили один раз.
        swap(["setInterval(", "setTimeout("]),
        // Продлевают реже, чем выходит срок.
        swap(["(TAKE_SECONDS * 1000) / 3", "TAKE_SECONDS * 1500"]),
        // Продлевают ровно тогда, когда срок кончается.
        swap(["(TAKE_SECONDS * 1000) / 3", "TAKE_SECONDS * 1000"]),
        // Продлевают навсегда.
        swap(["now() + make_interval(secs => $2)", "'infinity'::timestamptz + make_interval(secs => $2)"]),
        // У звонка убрали предел: дело зависло, а срок всё двигают.
        (solution) => `${solution}

// bank/bank.ts
async refund(payment: string, amount: number) {
  const answer = await fetch(\`\${process.env.NEIGHBORS_URL}/bank/refunds\`, {
    method: 'POST',
    body: JSON.stringify({ payment, amount }),
  });
  if (!answer.ok) throw new Error(\`Банк ответил \${answer.status}\`);
  return answer.json();
}`,
      ],
    },
    {
      file: "jobs/jobs.table.ts",
      async probe() {
        // Первый висит на звонке, который ничем не кончится, и его замораживают. Второй берёт задание по сроку.
        await setBank({ plan: ["молчит"], hold: true });
        const refund = await putRefund(7);
        if (!(await calls(1))) return ["  В таблице задание, а в банк за пять секунд никто не позвонил."];
        const began = Date.now();
        await worker("freeze", 1);
        await keeper("POST /workers?count=2");
        if (!(await calls(2, 8000))) return ["  Исполнителя заморозили посреди звонка, срок «взято до» вышел, а другой за восемь секунд задание не взял."];
        // Звонок первого обрывается через пять секунд; второй в это время ещё на линии.
        await sleep(Math.max(0, 5300 - (Date.now() - began)));
        await worker("wake", 1);
        await sleep(900);
        const made = (await ledger()).calls.length;
        const { tries, take_no: number } = await jobRow(refund.jobId);
        await setBank({ hold: false });
        if (made > 2 || tries > 0) return [`  Первый исполнитель очнулся и записал в задание своё «не вышло», хотя делает его уже второй.${made > 2 ? ` Отметка «взято до» снята, и в банк позвонили в третий раз.` : ""}`];
        if (number !== 2) return [`  Задание взяли дважды, а номер взятия в колонке take_no — ${number}. По нему и узнают опоздавшего.`];
        if (!(await allDone())) return ["  Второй исполнитель дозвонился до банка, а задание так и не отмечено сделанным."];

        // Задание забрал другой, на целую минуту. Первый ещё висит на звонке и продлевает — но уже не своё.
        const before = (await ledger()).calls.length;
        await setBank({ hold: true });
        const foreign = await putRefund(12);
        if (!(await calls(before + 1))) return ["  Появилось новое задание, а в банк за пять секунд никто не позвонил."];
        await query("UPDATE jobs SET take_no = take_no + 1, taken_until = clock_timestamp() + interval '1 minute' WHERE id = $1", [foreign.jobId]);
        await sleep(1800);
        const [{ left }] = await query("SELECT coalesce(extract(epoch FROM taken_until - clock_timestamp()), 0)::float8 AS left FROM jobs WHERE id = $1", [foreign.jobId]);
        await query("UPDATE jobs SET state = 'done' WHERE id = $1", [foreign.jobId]);
        await setBank({ hold: false });
        if (left < 40) return ["  Задание забрал другой исполнитель, и срок поставил свой. А первый всё ещё висит на звонке и переписывает «взято до» по-своему. Продлевать можно только своё взятие: в prolong тоже нужен номер."];

        const wrote = (await lateWrite(15, "отвечает", "сделано")) ?? (await lateWrite(19, "отказывает", "не вышло"));
        if (wrote) return [wrote];
        // И обычное задание после всего этого делается.
        await setBank({ hold: false });
        await putRefund(23);
        return (await allDone()) ? [] : ["  Новое задание за шесть секунд так и не сделано."];
      },
      right: [
        // Сначала запереть строку и сверить номер, потом писать.
        swap(["  await this.tx.query(\n    \"UPDATE jobs SET state = 'done' WHERE id = $1 AND take_no = $2\",\n    [id, takeNo],\n  );", "  const { rows: [row] } = await this.tx.query('SELECT take_no FROM jobs WHERE id = $1 FOR UPDATE', [id]);\n  if (row?.take_no !== takeNo) return;\n  await this.tx.query(\"UPDATE jobs SET state = 'done' WHERE id = $1\", [id]);"]),
      ],
      wrong: [
        // Смотрят только на срок: у второго он как раз не вышел.
        (solution) => solution.replaceAll("AND take_no = $2", "AND taken_until > now() AND $2 > 0"),
        // Номер растёт, а в записи его не проверяют.
        (solution) => solution.replaceAll("AND take_no = $2", "AND $2 > 0"),
        // Проверили в «сделано», забыли в «не вышло».
        swap(["`UPDATE jobs SET tries = tries + 1, last_error = $3, taken_until = NULL\n     WHERE id = $1 AND take_no = $2`", "`UPDATE jobs SET tries = tries + 1, last_error = $3, taken_until = NULL\n     WHERE id = $1 AND $2 > 0`"]),
        // Проверили в «не вышло», забыли в «сделано».
        swap(["state = 'done' WHERE id = $1 AND take_no = $2", "state = 'done' WHERE id = $1 AND $2 > 0"]),
        // Номер прочитали, сверили — и записали отдельным запросом, без замка.
        swap(["  await this.tx.query(\n    \"UPDATE jobs SET state = 'done' WHERE id = $1 AND take_no = $2\",\n    [id, takeNo],\n  );", "  const { rows: [row] } = await this.tx.query('SELECT take_no FROM jobs WHERE id = $1', [id]);\n  if (row?.take_no !== takeNo) return;\n  await this.tx.query(\"UPDATE jobs SET state = 'done' WHERE id = $1\", [id]);"]),
        // Продлевают, не глядя на номер.
        swap(["taken_until = now() + make_interval(secs => $3)\n     WHERE id = $1 AND take_no = $2", "taken_until = now() + make_interval(secs => $3)\n     WHERE id = $1 AND $2 > 0"]),
        // Номер не растёт: у обоих он один.
        swap(["take_no = take_no + 1,", "take_no = 1,"]),
      ],
    },
    {
      file: "jobs/runner.ts",
      async probe() {
        await setBank({ hold: true });
        const first = await putRefund(7);
        const second = await putRefund(8);
        if (!(await onCall())) return ["  В таблице два задания, а в банк за пять секунд никто не позвонил."];
        const leaving = worker("stop", 1);
        await sleep(400);
        await setBank({ hold: false });
        const { ms, killed } = await leaving;
        if (killed) return ["  Исполнителя попросили остановиться. Прошло десять секунд, он не ушёл, и его убили силой. Так при выкатке делает и Docker."];
        const [one, two] = [await jobRow(first.jobId), await jobRow(second.jobId)];
        if (one.state !== "done") return [`  Исполнителя попросили остановиться посреди звонка в банк. Он ушёл через ${seconds(ms)} с, а начатое бросил: задание не отмечено, и другой возьмёт его только через срок.`];
        if (two.state === "done") return ["  Исполнителя попросили остановиться, а он сделал ещё и следующее задание. Будь их в очереди тысяча, он не ушёл бы никогда."];
        if (two.taken_until) return ["  Исполнитель ушёл, а перед этим взял ещё одно задание и бросил его. Теперь оно ждёт, пока выйдет срок."];
        if (ms > 2400) return [`  Начатое сделано, но ушёл исполнитель только через ${seconds(ms)} с. Банк ответил через полсекунды, и дел у него больше не было.`];

        // Новый исполнитель берёт следующее сразу, а просьба без дел — уход без ожидания.
        await keeper("POST /workers?count=1");
        if (!(await allDone(5000))) return ["  Пришёл новый исполнитель, а оставшееся задание за пять секунд так и не сделал."];
        await sleep(300);
        const idle = await worker("stop", 1);
        if (idle.killed || idle.ms > 2000) return ["  Дел в таблице нет, исполнителя попросили остановиться, а он всё не уходит."];
        return [await moneyProblem([first, second])];
      },
      right: [
        // Круг написан иначе: сначала смотрят, не пора ли.
        `async loop() {
  do {
    if (this.stopping) return;
    const worked = await this.step().catch(() => false);
    if (!worked) await sleep(IDLE);
  } while (true);
}`,
      ],
      wrong: [
        // Вышел немедленно.
        swap(["process.on('SIGTERM', () => runner.stop());", "process.on('SIGTERM', () => process.exit(0));"]),
        // Просьбу услышал и забыл.
        swap(["  this.stopping = true;", "  console.log('Просят остановиться');"]),
        // Уходит, только когда закончатся дела.
        swap(["  while (!this.stopping) {", "  for (;;) {"], ["    if (!worked) await sleep(IDLE);", "    if (!worked && this.stopping) return;\n    if (!worked) await sleep(IDLE);"]),
        // Ушёл по часам: столько хватает не всегда.
        swap(["process.on('SIGTERM', () => runner.stop());", "process.on('SIGTERM', () => void setTimeout(() => process.exit(0), 200));"]),
        // Взял ещё одно и бросил.
        swap(["  while (!this.stopping) {", "  for (;;) {"], ["    if (!worked) await sleep(IDLE);", "    if (this.stopping) {\n      await transaction((tx) => new JobsTable(tx).next());\n      return;\n    }\n    if (!worked) await sleep(IDLE);"]),
      ],
    },
  ],
};
