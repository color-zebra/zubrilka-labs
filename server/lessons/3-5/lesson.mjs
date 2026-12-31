import { query } from "../../cli/db.mjs";
import { keeper, neighbors, setNeighbor } from "../../cli/http.mjs";
import { until } from "../../cli/measure.mjs";
import {
  answer, calls, checkout, jobs, ledger, moneyProblem, ok, onCall, putRefund, refundsOf, setBank, setWorkers, worker,
} from "../../cli/queues.mjs";
import { ageDone, queued } from "../../cli/redis.mjs";
import { sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

const times = (n) => `${n} ${n > 1 && n < 5 ? "раза" : "раз"}`;
const range = (from, count) => Array.from({ length: count }, (_, i) => from + i);
const line = (works) => neighbors("redis", { works });
const callsOf = async (payment) => (await ledger()).calls.filter((call) => call.payment === payment);
const inQueue = async (refundId) => (await queued()).filter((job) => job.refundId === refundId);
const state = async (refundId) => (await inQueue(refundId))[0];
/** Ждёт, пока банк отдаст деньги по стольким возвратам. */
const paid = (count, ms) => until(async () => (await ledger()).entries.length >= count, ms, 50);

/** Возврат, который принял сервер, в том виде, в каком его ждёт moneyProblem. */
const accepted = async (id) => {
  const [refund] = await refundsOf(id);
  return refund && { booking: id, payment: `pay-${1000 + id}`, amount: refund.amount, refundId: refund.id };
};

/** База медлит, когда возврат в таблице отмечают: перекладчик застрянет ровно между очередью и отметкой. */
const slowMark = () => query(`
  CREATE FUNCTION lab_slow() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(20); RETURN coalesce(NEW, OLD); END $$;
  CREATE TRIGGER lab_slow BEFORE UPDATE OR DELETE ON jobs FOR EACH ROW WHEN (OLD.kind = 'refund') EXECUTE FUNCTION lab_slow();`);
const quickMark = async () => {
  await query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'worker'");
  await query("DROP TRIGGER lab_slow ON jobs");
};

const setToday = (day) => query("UPDATE calendar SET today = $1", [day]);
const LEAVING = { "2032-02-12": range(381, 5), "2032-02-13": range(386, 5), "2032-02-14": range(391, 5), "2032-02-15": range(396, 5) };
/** Сколько напоминаний пришло каждому: guest381@example.com → 1. */
const reminders = async () => {
  const seen = {};
  for (const { to, text } of await neighbors("letters")) if (/выезд/i.test(text)) seen[to] = (seen[to] ?? 0) + 1;
  return (id) => seen[`guest${id}@example.com`] ?? 0;
};
const allReminded = (ids, wanted = 1) => until(async () => {
  const got = await reminders();
  return ids.every((id) => got(id) >= wanted);
}, 5000, 100);

export default {
  title: "То же на готовой очереди",
  redis: true,
  tasks: [
    {
      file: "queue/relay.ts",
      async probe() {
        // Redis упал, а хозяева принимают квартиры.
        await line(false);
        await sleep(300);
        const ids = [7, 8, 11];
        for (const id of ids) {
          const reply = await checkout(id, undefined, { timeout: 2000 });
          if (!ok(reply)) return [`  Redis не отвечает. Хозяин нажал «квартиру принял» по брони ${id}, и сервер ответил ${answer(reply)}. Принять квартиру можно и без очереди: задание подождёт в базе.`];
        }
        await sleep(800);
        // Убивают всех: что было только в памяти, пропало.
        await worker("kill", 1);
        await keeper("POST /restart-server");
        await line(true);
        await setWorkers(1);
        const refunds = [];
        for (const id of ids) refunds.push(await accepted(id));
        if (refunds.some((refund) => !refund)) return ["  Сервер принял квартиру, а строки о возврате в базе нет."];
        if (!(await paid(3, 8000))) return [`  Redis лежал, и в это время приняли три квартиры. Сервер и исполнителя перезапустили, Redis снова отвечает, прошло восемь секунд.\n${await moneyProblem(refunds)}`];

        // Перекладчика убивают между очередью и отметкой.
        // Банк пока молчит: сделанное очередь забыла бы, и второго такого же задания никто бы не увидел.
        await slowMark();
        await setBank({ hold: true });
        const next = await putRefund(12);
        const landed = await until(async () => (await inQueue(next.refundId)).length > 0, 3000, 50);
        await worker("kill", 1);
        await quickMark();
        await setWorkers(1);
        await until(async () => (await jobs()).every(({ kind, state }) => kind !== "refund" || state !== "waiting"), 3000);
        await sleep(300);
        const same = await inQueue(next.refundId);
        if (same.length > 1) return [`  Перекладчика убили после очереди, но до отметки. Он начал заново, и теперь один возврат лежит в очереди ${times(same.length)}, под номерами ${same.map(({ id }) => id).join(" и ")}. Дайте заданию номер, который узнают: тогда второе такое же очередь не возьмёт.`];
        await setBank({ hold: false });
        if (!(await paid(4, 8000))) return [`  Перекладчика убили посреди работы${landed ? ": в очередь возврат он положил, а в таблице не отметил" : ""}. Его запустили снова, прошло восемь секунд, а денег по брони 12 нет.`];
        if ((await jobs()).some(({ kind, state }) => kind === "refund" && state === "waiting")) return ["  Возвраты в очереди, а в таблице они так и ждут: перекладчик носит их снова и снова."];

        // Обычный день: всё работает. Возврат должен прийти в очередь одной дорогой.
        await setBank({ hold: true });
        const calm = await checkout(15);
        if (!ok(calm)) return [`  Redis и банк здоровы, хозяин нажал «квартиру принял», а сервер ответил ${answer(calm)}.`];
        const usual = await accepted(15);
        await until(async () => (await inQueue(usual.refundId)).length > 0, 3000, 50);
        await until(async () => (await jobs()).every(({ kind, state }) => kind !== "refund" || state !== "waiting"), 3000);
        await sleep(300);
        const roads = await inQueue(usual.refundId);
        if (roads.length > 1) return [`  Приняли одну квартиру, а возврат лежит в очереди ${times(roads.length)}, под номерами ${roads.map(({ id }) => id).join(" и ")}. Похоже, его кладёт и перекладчик, и сам сервер. Серверу очередь больше не нужна: он пишет только в таблицу.`];
        await setBank({ hold: false });
        if (!(await paid(5, 5000))) return ["  Redis и банк здоровы, а денег по брони 15 за пять секунд нет."];
        return [await moneyProblem([...refunds, next, usual])];
      },
      right: [
        // Номер — от возврата, а не от задания в таблице.
        swap(["{ jobId: `job-${id}` }", "{ jobId: `refund-${payload.refundId}` }"]),
        // Пачкой, одним вызовом.
        swap(["  for (const { id, payload } of jobs) {\n    await this.queue.add('refund', payload, { jobId: `job-${id}` });\n  }\n", "  await this.queue.addBulk(jobs.map(({ id, payload }) => ({ name: 'refund', data: payload, opts: { jobId: `job-${id}` } })));\n"]),
        // Отметка и очередь под одной транзакцией: погибли — база всё вернёт.
        `async step(): Promise<boolean> {
  return transaction(async (tx) => {
    const table = new JobsTable(tx);
    const jobs = await table.toMove();
    if (jobs.length === 0) return false;
    await table.markMoved(jobs.map(({ id }) => id));
    for (const { id, payload } of jobs) await this.queue.add('refund', payload, { jobId: \`job-\${id}\` });
    return true;
  });
}`,
      ],
      wrong: [
        // Сначала отметили, потом положили.
        `async step(): Promise<boolean> {
  const jobs = await transaction((tx) => new JobsTable(tx).toMove());
  if (jobs.length === 0) return false;
  await transaction((tx) => new JobsTable(tx).markMoved(jobs.map(({ id }) => id)));
  for (const { id, payload } of jobs) await this.queue.add('refund', payload, { jobId: \`job-\${id}\` });
  return true;
}`,
        // Своего номера у задания нет.
        swap([", { jobId: `job-${id}` }", ""]),
        // Положили, а отметить забыли.
        swap(["  await transaction((tx) => new JobsTable(tx).markMoved(jobs.map(({ id }) => id)));\n", ""]),
        // Не ждём очередь: «поставили и ладно».
        swap(["    await this.queue.add(", "    void this.queue.add("]),
        // Один номер на всех.
        swap(["`job-${id}`", "'refund'"]),
        // Перекладчик есть, а выезд по-прежнему ждёт Redis.
        (solution) => solution
          .replace("import { RefundsTable }", "import { RefundsQueue } from '../queue/index.ts';\nimport { RefundsTable }")
          .replace("export class Checkout {\n", "export class Checkout {\n  constructor(private readonly queue: RefundsQueue) {}\n\n")
          .replace("await jobs.add('refund', { refundId });", "await jobs.add('refund', { refundId });\n        await this.queue.add('refund', { refundId }, { jobId: `refund-${refundId}` });"),
        // Задание пишут в таблицу, но и прежнюю дорогу оставили.
        (solution) => solution
          .replace("import { RefundsTable }", "import { RefundsQueue } from '../queue/index.ts';\nimport { RefundsTable }")
          .replace("export class Checkout {\n", "export class Checkout {\n  constructor(private readonly queue: RefundsQueue) {}\n\n")
          .replace("await jobs.add('refund', { refundId });", "await jobs.add('refund', { refundId });\n        void this.queue.add('refund', { refundId }, { jobId: `direct-${refundId}` });"),
        // Прямо из сервера, но не дожидаясь.
        (solution) => solution
          .replace("import { RefundsTable }", "import { RefundsQueue } from '../queue/index.ts';\nimport { RefundsTable }")
          .replace("export class Checkout {\n", "export class Checkout {\n  constructor(private readonly queue: RefundsQueue) {}\n\n")
          .replace("await jobs.add('refund', { refundId });", "void this.queue.add('refund', { refundId }, { jobId: `refund-${refundId}` });"),
      ],
    },
    {
      file: "queue/settings.ts",
      async probe() {
        const all = [];
        const put = async (id) => {
          const refund = await putRefund(id);
          all.push(refund);
          return refund;
        };
        // Банк лежит две секунды. Пауза случайная, и шесть попыток изредка кончаются раньше: это невезение, а не ошибка. Не повезло —
        // пробуем с другим возвратом. Четыре раза подряд не везёт только тому, кто не ждёт или ждёт одинаково.
        let patient;
        for (const id of [7, 11, 12, 15]) {
          await setBank({ mode: "отказывает", delay: 20 });
          const { length } = (await ledger()).calls;
          patient = await putRefund(id);
          if (!(await calls(length + 1))) return ["  Возврат лежит в таблице, а в банк за пять секунд никто не позвонил. Перекладчик из первого задания на месте?"];
          await sleep(2200);
          await setBank({ mode: "отвечает" });
          const over = await until(async () => (await ledger()).entries.length > 0 || (await state(patient.refundId))?.state === "failed", 5000);
          if ((await ledger()).entries.length > 0) break;
          const { attempts = 0, error } = (await state(patient.refundId)) ?? {};
          if (over && attempts >= 6 && id !== 15) continue;
          return [`  Банк лежал две секунды и починился. А возврат остался среди неудавшихся: попыток было ${attempts}, последняя ошибка — ${JSON.stringify(error)}. Дайте ему MAX_TRIES попыток и растущие паузы между ними.`];
        }
        all.push(patient);

        // Волна: пять возвратов сорвались почти разом. Беда временная, хотя код начинается на четыре.
        await setBank({ plan: Array(10).fill("ещё идёт") });
        const wave = [];
        for (const id of range(110, 5)) wave.push(await put(id));
        const pauses = new Map();
        const calmed = await until(async () => {
          for (const { id, state, attempts, delay } of await queued()) if (state === "delayed" && attempts === 1 && delay > 0) pauses.set(id, delay);
          return (await ledger()).entries.length >= 6;
        }, 9000, 40);
        if (!calmed) {
          const lost = (await queued()).find(({ refundId, state }) => state === "failed" && wave.some((refund) => refund.refundId === refundId));
          return [lost && lost.attempts < 3
            ? "  Банк ответил 409: «Эту просьбу мы ещё выполняем». Через миг она была бы готова, а задание уже среди неудавшихся. Навсегда — только 422, остальные отказы бывают временными."
            : "  Банк по два раза ответил «ещё выполняем» на пять возвратов и починился. Прошло девять секунд, а деньги ушли не всем."];
        }
        if (pauses.size >= 3 && new Set(pauses.values()).size === 1) return [`  Пять возвратов сорвались почти разом, и пауза у всех одинаковая, ${[...pauses.values()][0]} мс. Значит, и вернутся они к банку все вместе. Добавьте разброс: у пакета для него есть поле jitter.`];

        // Закрытая карта и «слишком часто».
        const shut = await putRefund(8);
        await setBank({ closed: [shut.payment] });
        await until(async () => (await state(shut.refundId))?.state === "failed" || (await callsOf(shut.payment)).length > 1, 5000);
        const card = await state(shut.refundId);
        const rings = (await callsOf(shut.payment)).length;
        if (rings > 1) return ["  Карта гостя закрыта, и первый же ответ банка сказал, что не выйдет никогда. А в банк позвонили снова."];
        if (card?.state !== "failed") return ["  Карта гостя закрыта, денег гость не получил, а среди неудавшихся задания нет: о залоге никто не узнает."];
        if (!/карта закрыта/i.test(card.error ?? "")) return [`  Задание среди неудавшихся, а почему, не понять: ${JSON.stringify(card.error)}. Человек должен увидеть слова банка.`];

        await setBank({ plan: ["часто"] });
        const crowd = [];
        for (const id of range(100, 4)) crowd.push(await put(id));
        await until(async () => (await ledger()).calls.some(({ status }) => status === 429), 5000, 20);
        const hit = (await ledger()).calls.findLast(({ status }) => status === 429);
        if (!hit) return ["  Появились новые возвраты, а в банк за пять секунд никто не позвонил."];
        await sleep(1000);
        const pushy = (await ledger()).calls.filter(({ at }) => at > hit.ended + 100 && at < hit.ended + 850);
        if (pushy.length) return [`  Банк ответил 429 и попросил подождать секунду. За эту секунду ему позвонили ещё ${times(pushy.length)}. Просьба касается не одного задания, а всей очереди.`];
        if (!(await paid(10, 6000))) return [`  Банк один раз ответил «слишком часто». Прошло семь секунд, а возвраты сделаны не все.\n${await moneyProblem(crowd)}`];
        await until(async () => (await inQueue(crowd[0].refundId))[0]?.state === "completed", 1000);
        const spent = (await queued()).find(({ refundId, attempts }) => crowd.some((refund) => refund.refundId === refundId) && attempts > 1);
        if (spent) return [`  Банк ответил «слишком часто», и у задания пропала попытка: их уже ${spent.attempts}. Дело не сорвалось, мы просто поторопились.`];

        // Перекладчика убили до отметки: он принесёт сделанное задание ещё раз.
        const before = (await callsOf(patient.payment)).length;
        await query("UPDATE jobs SET state = 'waiting' WHERE id = $1", [patient.jobId]);
        await until(async () => (await jobs()).every(({ kind, state }) => kind !== "refund" || state !== "waiting"), 3000);
        await sleep(600);
        if ((await callsOf(patient.payment)).length > before) return ["  Перекладчик принёс в очередь задание, которое давно сделано, и его сделали ещё раз. Очередь удаляет сделанное сразу и номера не помнит. Пусть хранит хотя бы сутки."];

        // Одно задание будто сделали сорок дней назад, другое — двадцать часов назад.
        const [ancient, recent] = [(await state(crowd[0].refundId))?.id, (await state(crowd[1].refundId))?.id];
        if (ancient) await ageDone(ancient, 40 * 24);
        if (recent) await ageDone(recent, 20);

        // Деньги ушли, а ответа не будет.
        await setBank({ plan: ["поздно"] });
        const late = await put(200);
        await until(async () => (await callsOf(late.payment)).length > 0, 5000, 30);
        const finished = await until(async () => (await state(late.refundId))?.state === "completed", 9000);
        if (!finished) return ["  Банк взял трубку и молчит. Прошло девять секунд, а исполнитель всё слушает тишину, и очередь за ним стоит. Замок пакет продлит сам, а срок звонку должны поставить вы."];
        const twice = await moneyProblem([late]);
        if (twice) return [`  Банк отдал деньги, но ответить не успел. Исполнитель позвонил снова, и банк не узнал свою же просьбу: ключ повтора у неё был другой.\n${twice}`];

        // Убирают сделанное, когда заканчивают следующее.
        if (recent && !(await state(crowd[1].refundId))) return ["  Возврат сделали двадцать часов назад, а очередь его уже забыла. Принесёт перекладчик такое задание ещё раз, и его выполнят снова. Пусть помнит хотя бы сутки."];
        if (ancient && (await state(crowd[0].refundId))) return ["  Возврат сделали сорок дней назад, а он всё ещё лежит в Redis. Память там не бесконечная, и однажды новое задание будет некуда положить. Храните сделанное по сроку: сутки, а потом пусть уходит."];

        // Исполнителя убили посреди звонка.
        await setBank({ hold: true });
        const killed = await put(201);
        await onCall();
        await worker("kill", 1);
        await setBank({ hold: false });
        await setWorkers(1);
        if (!(await until(async () => (await state(killed.refundId))?.state === "completed", 9000))) return ["  Исполнителя убили посреди звонка в банк и запустили снова. Прошло девять секунд, а возврат не доделан."];
        return [await moneyProblem(all)];
      },
      right: [
        // Случайна вся пауза, а сделанное помнят неделю.
        swap(["jitter: 0.5", "jitter: 1"], ["{ age: 24 * 60 * 60 }", "{ age: 7 * 24 * 60 * 60 }"]),
        // Ключ — из номера задания: он у возврата один.
        swap(["`refund-${refundId}`", "`${job.id}`"]),
      ],
      wrong: [
        // Попытка одна, как и по умолчанию.
        swap(["  attempts: MAX_TRIES,\n", ""]),
        // Попыток много, пауз нет.
        swap(["  // Пауза каждый раз вдвое длиннее, и половина её — случайная.\n  backoff: { type: 'exponential', delay: FIRST_PAUSE, jitter: 0.5 },\n", ""]),
        // Паузы одинаковые: шесть попыток — это секунда с небольшим.
        swap(["type: 'exponential'", "type: 'fixed'"]),
        // Разброса нет.
        swap([", jitter: 0.5", ""]),
        // Любой отказ с кодом на четыре — навсегда.
        swap(["answer.status === 422", "answer.status >= 400 && answer.status < 500"]),
        // Сделанное не удаляют вовсе.
        swap(["  removeOnComplete: { age: 24 * 60 * 60 },\n", ""]),
        // Хранят последнюю сотню: в бойкий день это минуты, а в тихий — месяцы.
        swap(["{ age: 24 * 60 * 60 }", "{ count: 100 }"]),
        // Спутали секунды с минутами.
        swap(["{ age: 24 * 60 * 60 }", "{ age: 24 * 60 }"]),
        // Сделанное удаляют сразу.
        swap(["{ age: 24 * 60 * 60 }", "true"]),
        // Закрытая карта — обычная ошибка.
        swap(["    if (error instanceof Hopeless) throw new UnrecoverableError(error.message);\n", ""]),
        // Причину потеряли.
        swap(["new UnrecoverableError(error.message)", "new UnrecoverableError('Не вышло')"]),
        // «Слишком часто» — обычная ошибка.
        swap(["    if (error instanceof TooOften) {\n      await this.queue.rateLimit(error.wait);\n      throw Worker.RateLimitError();\n    }\n", ""]),
        // Попытку сберегли, а очередь не придержали.
        swap(["      await this.queue.rateLimit(error.wait);\n", ""]),
        // Придержали очередь и сочли дело сделанным.
        swap(["      throw Worker.RateLimitError();\n", "      return;\n"]),
        // Срока у звонка нет.
        swap(["    signal: AbortSignal.timeout(BANK_LIMIT),\n", ""]),
        // У каждой попытки свой ключ.
        swap(["`refund-${refundId}`", "`${job.id}-${job.attemptsMade}`"]),
      ],
    },
    {
      file: "reminders/remind.ts",
      workers: 4,
      async probe() {
        const [first, second, missed, last] = Object.values(LEAVING);
        if (!(await allReminded(first))) return ["  Завтра выезжают пятеро. Прошло пять секунд, а напоминание получили не все."];
        await sleep(1500);
        const many = async (ids, wanted = 1) => {
          const got = await reminders();
          return ids.map((id) => [id, got(id)]).find(([, count]) => count > wanted);
        };
        const extra = await many(first);
        if (extra) return [`  Копий программы четыре, и гость с бронью ${extra[0]} получил одно и то же напоминание ${times(extra[1])}. Копии друг о друге не знают, общая у них только база.`];

        // Выкатка: одна копия погибла и запустилась снова.
        await worker("kill", 2);
        await setWorkers(4);
        await sleep(1500);
        const again = await many(first);
        if (again) return [`  Одну копию перезапустили, и гость с бронью ${again[0]} получил напоминание ещё раз.`];

        // Новый день, а почта полторы секунды лежит. И гость, которому вчера напоминали, продлил на сутки.
        await setNeighbor("mail", { mode: "отказывает" });
        await setToday("2032-02-12");
        await sleep(1500);
        await setNeighbor("mail", { mode: "отвечает" });
        if (!(await allReminded(second))) return ["  В минуту напоминаний почта лежала. Она ожила, прошло пять секунд, а письма получили не все. Не ушло письмо — его надо отправить ещё раз."];
        const [stayed] = first;
        await query("UPDATE bookings SET check_out = '2032-02-13' WHERE id = $1", [stayed]);
        if (!(await allReminded([stayed], 2))) return [`  Гость с бронью ${stayed} вчера получил напоминание, а сегодня продлил жильё на сутки. Завтра он выезжает, а второго напоминания нет: программа считает, что этому гостю или за этот день уже напомнила.`];

        // Все копии проспали день.
        await setWorkers(0);
        await setToday("2032-02-14");
        await setWorkers(4);
        if (!(await allReminded(last))) return ["  Все копии стояли сутки и запустились снова. Прошло пять секунд, а те, кто выезжает завтра, напоминания не получили."];
        await sleep(1200);
        const got = await reminders();
        const late = missed.find((id) => got(id) > 0);
        if (late) return [`  Все копии простояли тринадцатое февраля. Теперь четырнадцатое, а гость с бронью ${late} получил письмо «завтра выезд» в день выезда. Опоздавшее напоминание хуже, чем никакого.`];
        const spare = (await many([...second, ...last])) ?? (await many([stayed], 2));
        if (spare) return [`  Гость с бронью ${spare[0]} получил одно и то же напоминание больше одного раза.`];
        return [];
      },
      right: [
        // Дата в имени стоит первой, вид не важен.
        swap(["`leave-${id}-${checkOut}`", "`${checkOut}/${id}/leave`"]),
      ],
      wrong: [
        // Отметка дня — в базе, письма копия шлёт сама.
        `// reminders/remind.ts — файл целиком
import { Injectable } from '@nestjs/common';
import { BookingsTable } from '../checkouts/index.ts';
import { transaction } from '../db/index.ts';
import { Mail } from '../mail/index.ts';
import { today } from './today.ts';

@Injectable()
export class Remind {
  constructor(private readonly mail: Mail) {}

  async run() {
    const stays = await transaction(async (tx) => {
      const day = await today(tx);
      const { rowCount } = await tx.query('INSERT INTO seen_events (id) VALUES ($1) ON CONFLICT DO NOTHING', [day]);
      return rowCount === 1 ? new BookingsTable(tx).leavingTomorrow() : [];
    });
    for (const { guestEmail, checkOut } of stays) await this.mail.send(guestEmail, \`Завтра, \${checkOut}, выезд до полудня\`);
  }
}`,
        // В имени нет даты.
        swap(["`leave-${id}-${checkOut}`", "`leave-${id}`"]),
        // Имя — один день на всех.
        swap(["`leave-${id}-${checkOut}`", "`leave-${checkOut}`"]),
        // Имени нет вовсе.
        swap([",\n          `leave-${id}-${checkOut}`,", ","]),
        // Имя записали, а повтор роняет всю порцию.
        swap(["\n     ON CONFLICT (unique_key) DO NOTHING", ""]),
        // Наверстали пропущенный день.
        (solution) => solution.replace("const stays = await new BookingsTable(tx).leavingTomorrow();", "const { rows: stays } = await tx.query(`SELECT id, guest_email AS \"guestEmail\", check_out AS \"checkOut\" FROM bookings, calendar WHERE check_out BETWEEN today AND today + 1`);"),
      ],
    },
  ],
};
