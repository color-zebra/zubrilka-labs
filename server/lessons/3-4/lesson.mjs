import { query } from "../../cli/db.mjs";
import { get, neighbors, post, setNeighbor } from "../../cli/http.mjs";
import { until } from "../../cli/measure.mjs";
import {
  allDone, answer, calls, jobs, ledger, moneyProblem, ok, openTransactions, putMail, putRefund, setBank, takeAway, watchPauses,
} from "../../cli/queues.mjs";
import { sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

const range = (from, count) => Array.from({ length: count }, (_, i) => from + i);
const seconds = (value) => value.toFixed(1).replace(".", ",");
const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
const jobRow = async (id) => (await jobs()).find((job) => job.id === id);
const callsOf = async (payment) => (await ledger()).calls.filter((call) => call.payment === payment);

export default {
  title: "Не вышло",
  tasks: [
    {
      file: "jobs/retry.ts",
      async probe() {
        const pauses = await watchPauses();
        await setNeighbor("mail", { mode: "отказывает" });
        await putMail(range(1, 20));
        await sleep(300);
        // Почта лежит, а банк здоров: возвраты её ждать не должны.
        const began = Date.now();
        const refunds = [await putRefund(7), await putRefund(8), await putRefund(11)];
        const quick = await until(async () => (await ledger()).entries.length === 3, 2500);
        if (!quick) return [`  Почта сломана, двадцать писем не уходят. Банк при этом здоров, а три возврата не ушли и за ${seconds((Date.now() - began) / 1000)} с. Похоже, исполнитель пережидает паузу сам и в это время ничего не делает.`];
        await until(async () => (await pauses()).filter(({ tries }) => tries === 4).length >= 15, 5000);
        const seen = await pauses();
        const of = (tries) => seen.filter((row) => row.tries === tries).map(({ pause }) => pause);
        if (of(1).length < 20) return ["  Почта отвечает ошибкой, а неудачи в таблице не записаны: в колонке tries почти везде ноль."];
        if (median(of(1)) < 0.03) return [`  Почта сломана, и на двадцать писем исполнитель позвонил ей уже ${(await neighbors("state")).mail.total} раз: берёт задание сразу после неудачи. В колонке not_before должно стоять, раньше какого времени его не трогать.`];
        const early = seen.find(({ next, until: allowed }) => next && next < allowed - 0.02);
        if (early) return ["  Пауза в not_before записана, а исполнитель на неё не смотрит: взял задание раньше срока."];
        if (of(4).length < 5) return [`  За пять секунд почти ни одно письмо не попробовали отправить четыре раза. Паузы слишком длинные: первая — около ${seconds(median(of(1)))} с.`];
        // Сравниваем самые длинные: у них случайная часть почти полная, и видно, от чего пауза считается.
        const [first, fourth] = [Math.max(...of(1)), Math.max(...of(4))];
        if (first > 0.32) return [`  После первой же неудачи пауза бывает ${seconds(first)} с. Начинать надо с FIRST_PAUSE, это 0,2 с: чаще всего беда проходит сразу.`];
        if (fourth >= 3 * first && fourth < 5.4 * first) return [`  После первой неудачи пауза до ${seconds(first)} с, после четвёртой — до ${seconds(fourth)} с. Растёт, но слишком медленно: каждая следующая должна быть вдвое длиннее прошлой, и к четвёртой набегает в восемь раз. С такими паузами все попытки сгорят раньше, чем сервис починят.`];
        if (fourth < 3 * first) return [`  После первой неудачи пауза около ${seconds(median(of(1)))} с, после четвёртой — около ${seconds(median(of(4)))} с. Она должна расти: чем дольше сервис лежит, тем реже его беспокоят.`];
        const longest = Math.max(...seen.map(({ pause }) => pause));
        const same = of(3);
        if (Math.max(...same) - Math.min(...same) < 0.12 * median(same)) return [`  Двадцать писем не ушли в один миг, и у всех после третьей неудачи пауза одинаковая, ${seconds(median(same))} с. Значит, и проснутся они в один миг и снова навалятся на почту все сразу. Добавьте разброс.`];

        // Почта ожила. Разбор — дело третьего задания, поэтому отложенное вернём в работу сами.
        await setNeighbor("mail", { mode: "отвечает" });
        await query("UPDATE jobs SET state = 'waiting', tries = 5 WHERE state = 'review'");
        if (!(await allDone(5000))) return ["  Почта ожила. Прошло пять секунд, а письма ушли не все."];
        const letters = new Set((await neighbors("state")).letters.map(({ to }) => to));
        if (letters.size !== 20) return [`  Почта ожила, все задания отмечены сделанными, а писем дошло ${letters.size} из двадцати.`];
        // И потолок: на десятой неудаче пауза не должна стать часом.
        await setNeighbor("mail", { mode: "отказывает" });
        const late = await putMail(range(30, 8));
        await query("UPDATE jobs SET tries = 4 WHERE id = ANY($1)", [late]);
        await until(async () => (await jobs()).filter(({ id, tries }) => late.includes(id) && tries > 4).length === late.length, 3000);
        const top = Math.max(longest, ...(await pauses()).map(({ pause }) => pause));
        if (top > 2.1) return [`  Пауза выросла до ${seconds(top)} с, а потолок, MAX_PAUSE, — две секунды.`];
        return [await moneyProblem(refunds)];
      },
      right: [
        // Вся пауза случайная, от нуля до потолка этой попытки.
        swap(["return full / 2 + (Math.random() * full) / 2;", "return Math.random() * full;"]),
        // Основание не два, а три.
        swap(["2 ** (tries - 1)", "3 ** (tries - 1)"]),
      ],
      wrong: [
        // Пауза одна и та же.
        swap(["Math.min(FIRST_PAUSE * 2 ** (tries - 1), MAX_PAUSE)", "FIRST_PAUSE"]),
        // Растёт, но у всех одинаковая.
        swap(["return full / 2 + (Math.random() * full) / 2;", "return full;"]),
        // Без потолка.
        swap(["Math.min(FIRST_PAUSE * 2 ** (tries - 1), MAX_PAUSE)", "FIRST_PAUSE * 2 ** (tries - 1)"]),
        // Растёт на шаг, а не вдвое.
        swap(["FIRST_PAUSE * 2 ** (tries - 1)", "FIRST_PAUSE * tries"]),
        // Случайную часть добавили сверх потолка.
        swap(["return full / 2 + (Math.random() * full) / 2;", "return full * (1 + Math.random() / 2);"]),
        // Сбились на шаг: первая пауза уже удвоена.
        swap(["2 ** (tries - 1)", "2 ** tries"]),
        // Пауза записана, а при взятии на неё не смотрят.
        swap(["\n         AND not_before <= now()", ""]),
        // Исполнитель спит сам.
        swap(["await transaction((tx) => new JobsTable(tx).countTry(job, String(error), pause));", "await sleep(pause);\n  await transaction((tx) => new JobsTable(tx).countTry(job, String(error), 0));"]),
        // Спит с заданием в руках, а паузу ещё и записывает.
        swap(["await transaction((tx) => new JobsTable(tx).countTry(job, String(error), pause));", "await transaction((tx) => new JobsTable(tx).countTry(job, String(error), pause));\n  await sleep(pause);"]),
      ],
    },
    {
      file: "bank/bank.ts",
      workers: 2,
      async probe() {
        await setBank({ limit: 5, delay: 20 });
        const refunds = [];
        for (const id of range(100, 25)) refunds.push(await putRefund(id));
        const finished = await allDone(14_000);
        const refused = (await ledger()).calls.filter(({ status }) => status === 429).length;
        const counted = (await jobs()).find(({ tries }) => tries > 0);
        if (refused > 3) return [`  Банк разрешает пять звонков в секунду. На двадцать пять возвратов он ответил «слишком часто» ${refused} раз. Исполнителей двое, и вместе они звонят чаще, чем можно: очередь к банку должна быть одна на всех.`];
        if (counted) return [`  Банк ответил «слишком часто», а у задания прибавилась неудача: tries — ${counted.tries}. Дело не сорвалось, мы просто поторопились.`];
        if (!finished) return [`  Двадцать пять возвратов при пяти в секунду — это около шести секунд. Прошло четырнадцать, а не сделано ${(await jobs()).filter(({ state }) => state !== "done").length}.`];

        // Тем же счётом в банке пользуется ещё одна программа, и предел выбрала она.
        await setBank({ limit: 0, plan: ["часто"] });
        await watchPauses();
        for (const id of range(200, 6)) refunds.push(await putRefund(id));
        const stop = await until(async () => (await ledger()).calls.some(({ status, payment }) => status === 429 && payment > "pay-1199"), 5000, 20);
        if (!stop) return ["  Появились новые возвраты, а в банк за пять секунд никто не позвонил."];
        const hit = (await ledger()).calls.findLast(({ status }) => status === 429);
        // Кто ждёт за талоном внутри транзакции, держит её открытой всю эту секунду. Короткие запросы пять раз подряд не попадутся.
        let asleep = true;
        await sleep(400);
        for (let i = 0; i < 5; i += 1) {
          asleep &&= (await openTransactions()) > 0;
          await sleep(80);
        }
        await sleep(200);
        if (asleep) return ["  Банк попросил подождать секунду, и исполнитель ждёт её внутри открытой транзакции. Очередь к банку всё это время заперта, а соединение с базой занято. Сначала закончите транзакцию, потом ждите."];
        const pushy = (await ledger()).calls.filter(({ at }) => at > hit.ended + 300 && at < hit.ended + 850);
        if (pushy.length) return [`  Банк ответил 429 и попросил подождать секунду. За эту секунду исполнители позвонили ему ещё ${pushy.length} раза, с другими возвратами. Просьба касалась не задания, а всех наших звонков.`];
        // К банку никто не ходит: очередь сдвинута. Но задание, которое отпустили без паузы, тут же берут снова и держат в руках всю секунду.
        const { jobId } = refunds.find(({ payment }) => payment === hit.payment);
        const [again] = await query("SELECT at FROM lab_takes WHERE job = $1 AND at > $2 ORDER BY at LIMIT 1", [jobId, hit.at / 1000]);
        if (again && again.at < hit.ended / 1000 + 0.9) return [`  Банк ответил 429 и попросил подождать секунду, а задание ${again.at < hit.ended / 1000 + 0.1 ? "тут же взяли снова" : `взяли снова уже через ${seconds(again.at - hit.ended / 1000)} с`}. В банк исполнитель не звонит, очередь туда стоит. Он просто держит задание в руках и ждёт, а письма в это время не уходят. Отпускайте задание с той паузой, которую назвал банк.`];
        const end = await allDone(6000);
        const unlucky = (await jobs()).find(({ tries }) => tries > 0);
        if (unlucky) return [`  Банк ответил «слишком часто», а у задания прибавилась неудача: tries — ${unlucky.tries}. Дело не сорвалось, мы просто поторопились.`];
        if (!end) return ["  Секунда прошла, а возвраты так и не сделаны."];
        return [await moneyProblem(refunds)];
      },
      right: [
        // Переждать и позвонить снова прямо здесь, не отпуская задания. Исполнитель тоже стоит, но срок банка он соблюдает: принимаем.
        `async refund(refund: BankRefund, key: string) {
  for (;;) {
    await sleep(await transaction((tx) => new LimitsTable(tx).turn('bank', BANK_GAP)));
    const answer = await fetch(\`\${process.env.NEIGHBORS_URL}/bank/refunds\`, {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify(refund),
      signal: AbortSignal.timeout(BANK_LIMIT),
    });
    if (answer.status !== 429) {
      if (!answer.ok) throw new Error(\`Банк ответил \${answer.status}\`);
      return answer.json();
    }
    const wait = Number(answer.headers.get('retry-after')) * 1000;
    await transaction((tx) => new LimitsTable(tx).hold('bank', wait));
  }
}`,
      ],
      wrong: [
        // 429 — обычная неудача.
        swap(["throw new TooOften(wait);", "throw new Error('Слишком часто');"]),
        // Отпустили без паузы: задание тут же берут снова и стоят с ним в очереди к банку.
        swap(["jobs.postpone(job, error.wait)", "jobs.postpone(job, 0)"]),
        // У каждого исполнителя свой счёт, в памяти.
        (solution) => solution.replace("  const turn = await transaction((tx) => new LimitsTable(tx).turn('bank', BANK_GAP));\n  await sleep(turn);", "  await sleep(BANK_GAP);").replace("/** Вернуть гостю", "/** Вернуть гостю"),
        // Без талонов: звоним, пока не откажут.
        swap(["  const turn = await transaction((tx) => new LimitsTable(tx).turn('bank', BANK_GAP));\n  await sleep(turn);\n", ""]),
        // Отодвинули одно задание, а не весь банк.
        swap(["    await transaction((tx) => new LimitsTable(tx).hold('bank', wait));\n", ""]),
        // Ждут внутри транзакции.
        swap(["  const turn = await transaction((tx) => new LimitsTable(tx).turn('bank', BANK_GAP));\n  await sleep(turn);", "  await transaction(async (tx) => { await sleep(await new LimitsTable(tx).turn('bank', BANK_GAP)); });"]),
        // Талон взяли, а своего времени не дождались.
        swap(["  await sleep(turn);\n", ""]),
      ],
    },
    {
      file: "jobs/runner.ts",
      workers: 2,
      async probe() {
        const closed = await putRefund(7);
        const broken = await putRefund(8);
        await setBank({ delay: 20, closed: [closed.payment], broken: [broken.payment] });
        const others = [];
        for (const id of range(100, 5)) others.push(await putRefund(id));
        await until(async () => (await jobRow(closed.jobId)).state !== "waiting", 3500);
        const shut = await jobRow(closed.jobId);
        const rings = (await callsOf(closed.payment)).length;
        if (shut.state === "done") return ["  Карта гостя закрыта, деньги на неё не вернуть. А задание отмечено сделанным: о залоге никто не узнает."];
        if (shut.state !== "review") return [`  Карта гостя закрыта: банк ответил 422 и вежливо объяснил, что деньги не вернуть. А исполнитель звонил ему об этом уже ${rings} раза и не собирается останавливаться.`];
        if (rings > 1) return [`  Карта гостя закрыта, и на разбор задание попало. Но сначала исполнитель звонил ${rings} раза, хотя уже первый ответ сказал, что не выйдет никогда.`];
        const word = /карта закрыта/i;
        if (!word.test(shut.last_error ?? "")) return [`  Задание лежит на разборе, а почему, не сказано: в last_error ${JSON.stringify(shut.last_error)}. Человек, который откроет таблицу, должен увидеть слова банка: «Карта закрыта…».`];
        if (!(await until(async () => (await jobRow(broken.jobId)).state !== "waiting", 13_000))) return [`  На одном возврате банк ломается каждый раз. Прошло шестнадцать секунд, звонков ${(await callsOf(broken.payment)).length}, а исполнитель всё пробует. После MAX_TRIES попыток надо звать человека.`];
        const stuck = await jobRow(broken.jobId);
        if (stuck.state === "done") return ["  Последняя попытка не удалась, и задание отметили сделанным. Гость без денег, а в таблице порядок."];
        const tried = (await callsOf(broken.payment)).length;
        if (tried < 4) return [`  Банк один раз сломался, и задание ушло на разбор после ${tried} звонков. Временная беда лечится повтором, человека зовут, когда попытки кончились.`];
        if (tried > 6) return [`  Попыток должно быть MAX_TRIES, то есть шесть, а в банк звонили ${tried}. Неудачу, которая случилась только что, тоже надо посчитать.`];
        if (!stuck.last_error) return ["  Попытки кончились, задание на разборе, а причина не записана."];
        const waiting = (await jobs()).filter(({ id }) => others.some(({ jobId }) => jobId === id)).find(({ state }) => state !== "done");
        if (waiting) return ["  Два задания не выходят, и из-за них стоят остальные: здоровые возвраты не сделаны."];

        // «Слишком часто» на последней попытке — ещё не беда.
        await setBank({ plan: ["часто"] });
        const last = await putRefund(200, 0, query, 5);
        if (!(await until(async () => (await jobRow(last.jobId)).state !== "waiting", 6000))) return ["  Банк попросил подождать секунду. Прошло шесть, а возврат не сделан."];
        if ((await jobRow(last.jobId)).state !== "done") return ["  У задания оставалась одна попытка, и банк ответил «слишком часто». Задание ушло на разбор, хотя через секунду банк принял бы его."];

        // Код на четыре — ещё не приговор.
        await setBank({ plan: ["ещё идёт"] });
        const busy = await putRefund(201);
        await until(async () => (await jobRow(busy.jobId)).state !== "waiting", 5000);
        const later = await jobRow(busy.jobId);
        if (later.state === "review") return ["  Банк ответил 409: «Эту просьбу мы ещё выполняем». Через миг она была бы готова, а задание уже на разборе. Навсегда — только 422, остальные отказы бывают временными."];
        if (later.state !== "done") return ["  Банк один раз ответил 409: «Эту просьбу мы ещё выполняем». Прошло пять секунд, а возврат не сделан."];

        // Банк отказывает опоздавшему: задание взял уже другой.
        await setBank({ closed: [closed.payment, "pay-1202"], delay: 400 });
        const slow = await putRefund(202);
        if (!(await until(async () => (await callsOf(slow.payment)).length === 1, 5000, 20))) return ["  Появился новый возврат, а в банк за пять секунд никто не позвонил."];
        await takeAway(slow.jobId, () => setBank({ delay: 20 }));
        await sleep(300);
        if ((await jobRow(slow.jobId)).state !== "waiting") return ["  Исполнитель ждал банк слишком долго, и задание взял другой: номер взятия вырос на единицу. Тут первый дождался отказа и отправил на разбор задание, которое уже не его. Второй в это время ещё работает."];
        return [await moneyProblem([...others, last, busy])];
      },
      right: [
        // Причину пишут своими словами, вместе со словами банка.
        swap(["return jobs.putAside(job, String(error));", "return jobs.putAside(job, `Попытка ${tries}: ${error}`);"]),
      ],
      wrong: [
        // Повторяют вечно.
        swap(["error instanceof Hopeless || tries >= MAX_TRIES", "error instanceof Hopeless"]),
        // «Сделано» после последней попытки.
        swap(["return jobs.putAside(job, String(error));", "return jobs.markDone(job);"]),
        // Закрытую карту пробуют все шесть раз.
        swap(["error instanceof Hopeless || tries >= MAX_TRIES", "tries >= MAX_TRIES"]),
        // Забыли посчитать неудачу, которая только что случилась.
        swap(["tries >= MAX_TRIES", "job.tries >= MAX_TRIES"]),
        // Любой отказ с кодом на четыре — навсегда.
        swap(["answer.status === 422", "answer.status >= 400 && answer.status < 500"]),
        // Номер взятия не проверили.
        swap(["last_error = $3,\n            taken_until = NULL\n     WHERE id = $1 AND take_no = $2", "last_error = $3,\n            taken_until = NULL\n     WHERE id = $1 AND $2 > 0"]),
        // На разбор после первой же неудачи.
        swap(["tries >= MAX_TRIES", "tries >= 1"]),
        // Причину не записали.
        swap(["last_error = $3,\n            taken_until = NULL\n     WHERE id = $1", "taken_until = NULL\n     WHERE $3 <> '' AND id = $1"]),
        // 429 считают попыткой.
        swap(["    if (error instanceof TooOften) return jobs.postpone(job, error.wait);\n", ""]),
        // Причина есть, но не та: слова банка потеряли.
        swap(["throw new Hopeless(error);", "throw new Hopeless('Не вышло');"]),
      ],
    },
    {
      file: "jobs/jobs.table.ts",
      workers: 0,
      async probe() {
        const health = async () => (await get("/health/jobs")).body;
        const empty = await health();
        if (empty?.oldest !== 0 || empty?.review !== 0) return [`  Таблица заданий пуста, а /health/jobs отвечает ${JSON.stringify(empty)}. Должно быть {"oldest":0,"review":0}.`];
        // Исполнителей нет вовсе. Самое время это заметить.
        const [done, old, fresh] = [await putRefund(7), await putRefund(8), await putRefund(11)];
        await query("UPDATE jobs SET created_at = now() - interval '2 days', state = 'done' WHERE id = $1", [done.jobId]);
        // Самое старое ждёт паузы после неудачи, другое взято прямо сейчас: гостю всё равно, он без денег в обоих случаях.
        await query("UPDATE jobs SET created_at = now() - interval '10 minutes', not_before = now() + interval '1 hour' WHERE id = $1", [old.jobId]);
        const aside = [await putRefund(12), await putRefund(15)];
        await query("UPDATE jobs SET state = 'review', tries = 6, last_error = 'Банк ответил 500', created_at = now() - interval '1 day' WHERE id = ANY($1)", [aside.map(({ jobId }) => jobId)]);
        const seen = await health();
        if (seen?.review !== 2) return [`  На разборе два задания, а /health/jobs отвечает ${JSON.stringify(seen)}.`];
        if (Math.abs(seen.oldest - 600) > 30) return [`  Исполнителей нет, самое старое из ждущих заданий лежит десять минут. А /health/jobs говорит oldest ${JSON.stringify(seen.oldest)}, должно быть около 600.${seen.oldest < 60 ? " Это задание ждёт паузы после неудачи, но гость-то ждёт денег: считать надо всех waiting." : ""}${seen.oldest > 80_000 ? " Сделанные и отложенные задания никого не ждут, их возраст не важен." : ""}`];

        await query("UPDATE jobs SET not_before = now(), taken_until = now() + interval '1 minute' WHERE id = $1", [old.jobId]);
        const taken = await health();
        if (Math.abs(taken?.oldest - 600) > 30) return [`  Самое старое задание лежит десять минут, и его только что взяли в работу. А /health/jobs говорит oldest ${JSON.stringify(taken?.oldest)}. Взятое — ещё не сделанное: вдруг исполнитель на нём и завис. Считать надо всех waiting.`];
        await query("UPDATE jobs SET taken_until = NULL WHERE id = $1", [old.jobId]);

        // Деньги по первому отложенному банк когда-то уже отдал, а мы об этом не узнали.
        await neighbors("ledger", { events: "нет" });
        await neighbors(`bank/refunds`, { payment: aside[0].payment, amount: aside[0].amount, refundId: aside[0].refundId }, { "idempotency-key": `refund-${aside[0].refundId}` });
        await setBank({ broken: [aside[0].payment] });
        const total = (await jobs()).length;
        const twice = await Promise.all([post(`/jobs/${aside[0].jobId}/retry`), post(`/jobs/${aside[0].jobId}/retry`)]);
        const bad = twice.find((reply) => !ok(reply));
        if (bad) return [`  Дежурный дважды нажал «запустить заново», и сервер ответил ${answer(bad)}.`];
        const after = await jobs();
        if (after.length !== total) return [`  Дежурный дважды нажал «запустить заново», и заданий стало больше: было ${total}, теперь ${after.length}. Нужно вернуть в работу то же самое задание, а не завести новое.`];
        if (after.find(({ id }) => id === aside[0].jobId).state !== "waiting") return ["  Дежурный нажал «запустить заново», а задание так и лежит на разборе."];
        await post(`/jobs/${done.jobId}/retry`);
        if ((await jobRow(done.jobId)).state !== "done") return ["  Запустить заново попросили задание, которое давно сделано, и сервер послушался. Вернуть в работу можно только то, что лежит на разборе."];

        // Теперь исполнитель. Первая же попытка сорвётся, и запас попыток должен быть полным.
        const { setWorkers } = await import("../../cli/queues.mjs");
        await setWorkers(1);
        await until(async () => (await callsOf(aside[0].payment)).some(({ status }) => status === 500), 5000, 20);
        await setBank({ broken: [] });
        await until(async () => (await jobRow(aside[0].jobId)).state !== "waiting", 8000);
        const [again, other] = [await jobRow(aside[0].jobId), await jobRow(aside[1].jobId)];
        if (again.state === "review") return ["  Задание запустили заново, банк один раз сломался, и оно тут же вернулось на разбор. Счёт попыток остался прежним, и новых ему не дали."];
        if (again.state !== "done") return ["  Задание запустили заново, прошло восемь секунд, а оно не сделано."];
        if (other.state !== "review") return ["  Заново запустили одно задание, а с разбора ушло и второе, о котором никто не просил."];
        await allDoneBut(other.id);
        const paid = await moneyProblem([aside[0], old, fresh]);
        return paid ? [`  Возврат с разбора запустили заново. Банк по нему когда-то уже отдал деньги, только мы не дождались ответа.\n${paid}`] : [];
      },
      right: [
        // Возраст считают в коде, а не в запросе.
        swap(["  const { rows } = await this.tx.query(\n    `SELECT count(*) FILTER (WHERE state = 'review')::integer AS review,\n            coalesce(extract(epoch FROM\n              now() - min(created_at) FILTER (WHERE state = 'waiting')), 0)::integer AS oldest\n     FROM jobs`,\n  );\n  return rows[0];", "  const { rows } = await this.tx.query(\"SELECT state, created_at AS \\\"createdAt\\\" FROM jobs WHERE state IN ('waiting', 'review')\");\n  const ages = rows.filter(({ state }) => state === 'waiting').map(({ createdAt }) => (Date.now() - createdAt.getTime()) / 1000);\n  return { oldest: Math.round(Math.max(0, ...ages)), review: rows.length - ages.length };"]),
      ],
      wrong: [
        // Попытки не обнулили.
        swap(["state = 'waiting', tries = 0,", "state = 'waiting',"]),
        // Завели новое задание, старое осталось.
        `async retry(id: number): Promise<boolean> {
  const { rowCount } = await this.tx.query('INSERT INTO jobs (kind, payload) SELECT kind, payload FROM jobs WHERE id = $1', [id]);
  return rowCount === 1;
}`,
        // Запускают что угодно, даже сделанное.
        swap([" AND state = 'review'`", "`"]),
        // Возвращают весь разбор разом.
        swap(["WHERE id = $1 AND state = 'review'", "WHERE $1 > 0 AND state = 'review'"]),
        // Возраст — по всем заданиям подряд.
        swap(["now() - min(created_at) FILTER (WHERE state = 'waiting')), 0)", "now() - min(created_at)), 0)"]),
        // Отложенных на паузу не видят.
        swap(["FILTER (WHERE state = 'waiting')", "FILTER (WHERE state = 'waiting' AND not_before <= now())"]),
        // Взятых не видят.
        swap(["FILTER (WHERE state = 'waiting')", "FILTER (WHERE state = 'waiting' AND (taken_until IS NULL OR taken_until < now()))"]),
        // Самое новое вместо самого старого.
        swap(["min(created_at)", "max(created_at)"]),
      ],
    },
  ],
};

/** Ждёт, пока сделают всё, кроме одного отложенного. */
const allDoneBut = (id) => until(async () => (await jobs()).every((job) => job.id === id || job.state === "done"), 6000);
