import { query } from "../../cli/db.mjs";
import { until } from "../../cli/measure.mjs";
import { answer, ledger, ok, onCall, setBank, setWorkers, worker } from "../../cli/queues.mjs";
import {
  bookStay, chargesOf, lateCount, liveCodes, lockBook, named, over, reaches, setLocks, stayProblem, stayRow,
} from "../../cli/stays.mjs";
import { sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

const range = (from, count) => Array.from({ length: count }, (_, i) => from + i);
const accepted = (reply) => ok(reply) || reply.status === 202;
/** Забронировать. Возвращает номер операции, а если сервер не принял — бросает его ответ. */
async function begin(flatId, card, night) {
  const reply = await bookStay(flatId, card, night);
  if (!accepted(reply)) throw new Error(`Сервер не принял бронь: ${answer(reply)}`);
  return reply.body.id;
}
const onLocks = () => until(async () => (await lockBook()).open > 0, 5000, 30);
const charged = (id, ms = 5000) => until(async () => (await chargesOf(id)).length > 0, ms, 20);

/** База медлит, когда ведущий записывает сделанное: проверка успеет убить его между делом и записью. */
const slowDown = (event) => query(`
  CREATE FUNCTION lab_slow() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(20); RETURN NEW; END $$;
  CREATE TRIGGER lab_slow BEFORE ${event} EXECUTE FUNCTION lab_slow();`);
const sleeping = () => until(async () => (await query("SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event = 'PgSleep'")).length > 0, 2500, 30);
/** Убивает ведущего посреди записи, возвращает базе обычную скорость и запускает ведущего снова. */
async function killInSave(meanwhile = () => {}) {
  await sleeping();
  await worker("kill", 1);
  await query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'worker'");
  await query("DROP FUNCTION lab_slow() CASCADE");
  await meanwhile();
  await setWorkers(1);
}
const revive = async () => {
  await worker("kill", 1);
  await setBank({ hold: false });
  await setLocks({ hold: false });
  await setWorkers(1);
};
const hurry = (id) => query("UPDATE stays SET deadline = now() WHERE id = $1", [id]);

export default {
  title: "Три шага и обратно",
  tasks: [
    {
      file: "stays/leader.ts",
      async probe() {
        const plain = await begin(7);
        if ((await over(plain)) !== "done") return [`  Банк и замки здоровы, а гостя за шесть секунд не поселили: состояние ${named((await stayRow(plain)).state)}.`];
        const wrong = await stayProblem([plain]);
        if (wrong) return [wrong];

        // Тот же гость, та же квартира, та же цена, другая ночь.
        const night = await begin(7, "card-7", 14);
        if ((await over(night)) !== "done") return [`  Тот же гость забронировал эту же квартиру ещё на одну ночь, и за шесть секунд его не поселили: состояние ${named((await stayRow(night)).state)}.`];
        if ((await chargesOf(night)).length < 2) return ["  Гость забронировал ту же квартиру ещё на одну ночь, а банк денег не взял: принял просьбу за повтор первой. Ключ у двух разных броней вышел одинаковый, и вторая ночь досталась бесплатно."];

        // Ведущего убивают на звонке в банк, потом — на звонке в сервис замков. Каждый раз другая операция.
        await setBank({ hold: true });
        const first = await begin(8);
        if (!(await onCall())) return ["  Гость забронировал, а в банк за пять секунд никто не позвонил."];
        await revive();
        const one = await over(first, 7000);
        if (one !== "done") return [`  Ведущего убили на звонке в банк и запустили снова. Прошло семь секунд, а гость не поселён: состояние ${named(one)}.`];
        const early = await stayProblem([first]);
        if (early) return [`  Ведущего убили на звонке в банк и запустили снова.\n${early}`];

        await setLocks({ hold: true });
        const second = await begin(11);
        if (!(await onLocks())) return ["  Деньги списаны, а в сервис замков за пять секунд никто не позвонил."];
        await revive();
        const two = await over(second, 7000);
        if (two !== "done") return [`  Ведущего убили на звонке в сервис замков и запустили снова. Прошло семь секунд, а гость не поселён: состояние ${named(two)}.`];
        const twice = await stayProblem([second]);
        if (twice) return [`  Ведущего убили на звонке в сервис замков и запустили снова.\n${twice}`];

        // Между делом и записью: банк уже списал, а в базе об этом ещё ни слова.
        const third = await begin(12);
        await query("UPDATE jobs SET not_before = now() + interval '1 hour' WHERE kind = 'stay' AND state = 'waiting'");
        await query("UPDATE stays SET state = 'dates-held' WHERE id = $1 AND state = 'new'", [third]);
        await query("INSERT INTO nights SELECT flat_id, check_in, id FROM stays WHERE id = $1 ON CONFLICT DO NOTHING", [third]);
        await slowDown("INSERT ON jobs FOR EACH ROW WHEN (NEW.kind = 'stay')");
        await query("UPDATE jobs SET not_before = now() WHERE kind = 'stay' AND state = 'waiting'");
        await charged(third);
        await killInSave();
        const three = await over(third, 7000);
        if (three !== "done") return [`  Ведущего убили, когда он записывал следующий шаг. Прошло семь секунд, а операция стоит: состояние ${named(three)}. Кто теперь её сдвинет?`];
        const unsaved = await stayProblem([third]);
        if (unsaved) return [`  Банк списал деньги, и тут ведущего убили: записать этого он не успел. Его запустили снова.\n${unsaved}`];

        // Пока ведущий ждёт банк, операцию ведёт уже другой: записал «деньги списаны» и поставил своё задание.
        await setBank({ hold: true });
        const shared = await begin(16);
        if (!(await onCall())) return ["  Гость забронировал, а в банк за пять секунд никто не позвонил."];
        await query("UPDATE stays SET state = 'paid' WHERE id = $1", [shared]);
        await query("INSERT INTO jobs (kind, payload, not_before) VALUES ('stay', jsonb_build_object('stayId', $1::integer), now() + interval '1 hour')", [shared]);
        await setBank({ hold: false });
        await sleep(1000);
        if ((await stayRow(shared)).state !== "paid") return ["  Пока ведущий ждал банк, операцию подхватил другой: записал «деньги списаны» и поставил своё задание. А первый дождался ответа и поставил ещё одно. Теперь одну операцию ведут двое, и к двери выдадут два кода. Следующее задание ставит только тот, кому move ответил true."];
        await query("UPDATE jobs SET not_before = now() WHERE kind = 'stay' AND state = 'waiting'");
        if ((await over(shared)) !== "done") return ["  Операцию подхватил другой ведущий, и она встала."];
        return [];
      },
      right: [
        // Все шаги подряд в одном задании, но каждый записан.
        swap(["private async step(stay: Stay) {\n  switch", "private async step(stay: Stay): Promise<void> {\n  switch"], ["  await transaction(async (tx) => {\n    const moved = await new StaysTable(tx).move(stay, state, code);\n    // Состояние уже другое — нас опередили, и следующий шаг поставил тот, кто опередил.\n    if (moved && !isFinal(state)) await new JobsTable(tx).add('stay', { stayId: stay.id });\n  });\n}", "  const moved = await transaction((tx) => new StaysTable(tx).move(stay, state, code));\n  if (moved && !isFinal(state)) await this.step({ ...stay, state });\n}"]),
        // Состояние и следующее задание — порознь. Погибнет между ними — текущее задание возьмут снова, а состояние уже новое.
        swap(["  await transaction(async (tx) => {\n    const moved = await new StaysTable(tx).move(stay, state, code);\n    // Состояние уже другое — нас опередили, и следующий шаг поставил тот, кто опередил.\n    if (moved && !isFinal(state)) await new JobsTable(tx).add('stay', { stayId: stay.id });\n  });", "  const moved = await transaction((tx) => new StaysTable(tx).move(stay, state, code));\n  if (moved && !isFinal(state)) await transaction((tx) => new JobsTable(tx).add('stay', { stayId: stay.id }));"]),
      ],
      wrong: [
        // У каждой попытки списать — свой ключ.
        swap(["await this.bank.charge(stay.card, stay.price, `stay-${stay.id}`)", "await this.bank.charge(stay.card, stay.price, randomUUID())"]),
        // Ключ — квартира.
        swap(["stay.price, `stay-${stay.id}`)", "stay.price, `stay-${stay.flatId}`)"]),
        // Ключ — карта и цена.
        swap(["stay.price, `stay-${stay.id}`)", "stay.price, `${stay.card}-${stay.price}`)"]),
        // Опоздавший тоже ставит следующее задание.
        swap(["if (moved && !isFinal(state))", "if (!isFinal(state))"]),
        // Шаг записан раньше, чем сделан.
        swap(["      await this.bank.charge(stay.card, stay.price, `stay-${stay.id}`);\n      return this.save(stay, 'paid');", "      await this.save(stay, 'paid');\n      await this.bank.charge(stay.card, stay.price, `stay-${stay.id}`);\n      return;"]),
        // Следующего задания нет вовсе.
        swap(["    if (moved && !isFinal(state)) await new JobsTable(tx).add('stay', { stayId: stay.id });\n", ""]),
        // Код выдали, а записать его забыли.
        swap(["this.save(stay, 'done', code)", "this.save(stay, 'done')"]),
      ],
    },
    {
      file: "stays/leader.ts",
      async probe() {
        // Кодов нет: деньги обратно, даты свободны.
        await setLocks({ mode: "пусто" });
        const none = await begin(7);
        const end = await over(none);
        if (end !== "cancelled") return [`  Сервис замков ясно ответил, что кодов нет. Прошло шесть секунд, а операция стоит: состояние ${named(end)}. С гостя списаны деньги, и никто ему ничего не скажет.`];
        const debt = await stayProblem([none]);
        if (debt) return [`  Сервис замков ясно ответил, что кодов нет.\n${debt}`];

        // Карта отклонена: до замков дело не дошло, даты свободны.
        await setLocks({ mode: "отвечает" });
        await setBank({ closed: ["card-8"] });
        const asked = (await lockBook()).calls.length;
        const poor = await begin(8);
        const stop = await over(poor);
        if (stop !== "cancelled") return [`  Банк отклонил карту. Прошло шесть секунд, а операция не закончилась: состояние ${named(stop)}.`];
        const left = await stayProblem([poor]);
        if (left) return [`  Банк отклонил карту.\n${left}`];
        if ((await lockBook()).calls.length > asked) return ["  Банк отклонил карту, а код от двери всё равно попросили."];

        // Обратный шаг тоже срывается: ошибка, потом тишина. Отменённой операцию считать рано.
        await setLocks({ mode: "пусто" });
        await setBank({ plan: ["отвечает", "отказывает", "молчит"] });
        const hard = await begin(11);
        const back = await over(hard, 9000);
        if (back !== "cancelled") return [`  Кодов нет, а банк вернул деньги только с третьего раза. Прошло девять секунд: состояние ${named(back)}.`];
        const lost = await stayProblem([hard]);
        if (lost) return [`  Кодов нет, пошли назад, а банк с первого раза деньги не вернул.\n${lost}`];

        // Ведущего убивают на обратной дороге.
        await setLocks({ delay: 700 });
        const killed = await begin(12);
        await charged(killed);
        await setBank({ hold: true });
        await onCall();
        await revive();
        const rest = await over(killed, 7000);
        if (rest !== "cancelled") return [`  Ведущего убили, когда он возвращал деньги. Его запустили снова, прошло семь секунд: состояние ${named(rest)}.`];
        const half = await stayProblem([killed]);
        if (half) return [`  Ведущего убили, когда он возвращал деньги, и запустили снова.\n${half}`];

        // Повернули, и тут же погибли. К новому ведущему коды уже есть.
        await setLocks({ mode: "отвечает", delay: 100, plan: ["пусто"] });
        await slowDown("UPDATE ON stays FOR EACH ROW WHEN (OLD.state = 'paid' AND NEW.state <> 'done')");
        const torn = await begin(16);
        await killInSave();
        await over(torn, 7000);
        const seam = await stayProblem([torn]);
        if (seam) return [`  Кодов не было, и ведущий пошёл назад, но записать этого не успел: его убили. Новый начал с того, что в базе, а там по-прежнему «деньги списаны», и код к этому времени нашёлся.\n${seam}\n  Сначала запишите поворот, потом отменяйте: по одному шагу за раз.`];

        // Сбой — не отказ: замки ответили ошибкой 500 и через секунду починились.
        await setLocks({ mode: "отвечает", delay: 100, plan: ["отказывает", "отказывает"] });
        const [busy, again] = [await begin(15), await begin(7, "card-7-other")];
        const got = await over(busy);
        if (got !== "done") return [`  Сервис замков дважды ответил ошибкой 500 и починился. А ведущий уже повернул назад: состояние ${named(got)}. Сбой — не отказ, такой шаг повторяют.`];
        if ((await over(again)) !== "done") return ["  Первую бронь этой квартиры отменили, а второму гостю на те же даты её не отдают."];
        return [await stayProblem([busy, again])];
      },
      right: [
        // Повернуть решают внутри самих шагов.
        (solution) => solution
          .replace("  try {\n    await this.step(stay);\n  } catch (error) {\n    const back = IF_REFUSED[stay.state];\n    // Не отказ, а сбой или тишина: состояние прежнее, шаг повторят.\n    if (!(error instanceof Hopeless) || !back) throw error;\n    await this.save(stay, back);\n  }\n", "  return this.step(stay);\n")
          .replace("      await this.bank.charge(stay.card, stay.price, `stay-${stay.id}`);\n      return this.save(stay, 'paid');", "      try {\n        await this.bank.charge(stay.card, stay.price, `stay-${stay.id}`);\n      } catch (error) {\n        if (error instanceof Hopeless) return this.save(stay, 'undo-dates');\n        throw error;\n      }\n      return this.save(stay, 'paid');")
          .replace("      const code = await this.locks.issue(`stay-${stay.id}`);\n      return this.save(stay, 'done', code);", "      const code = await this.locks.issue(`stay-${stay.id}`).catch((error) => {\n        if (error instanceof Hopeless) return null;\n        throw error;\n      });\n      return code ? this.save(stay, 'done', code) : this.save(stay, 'undo-money');"),
      ],
      wrong: [
        // Всё назад одним махом, а в базу — в самом конце.
        swap(["    await this.save(stay, back);\n", "    if (back === 'undo-money') await this.bank.giveBack(`stay-${stay.id}`);\n    await transaction((tx) => new NightsTable(tx).release(stay));\n    await this.save(stay, 'cancelled');\n"]),
        // Даты отпустили, а про деньги забыли.
        swap(["  paid: 'undo-money',", "  paid: 'undo-dates',"]),
        // Любая ошибка — назад.
        swap(["!(error instanceof Hopeless) || !back", "!back"]),
        // «Отменена» — сразу, без обратных шагов.
        swap(["  'dates-held': 'undo-dates',\n  paid: 'undo-money',", "  'dates-held': 'cancelled',\n  paid: 'cancelled',"]),
        // Деньги вернули, а даты заняты.
        swap(["return this.save(stay, 'undo-dates');", "return this.save(stay, 'cancelled');"]),
        // Обратный шаг не вышел — махнули рукой.
        swap(["await this.bank.giveBack(`stay-${stay.id}`);", "await this.bank.giveBack(`stay-${stay.id}`).catch(() => {});"]),
        // Записали раньше, чем вернули.
        swap(["      await this.bank.giveBack(`stay-${stay.id}`);\n      return this.save(stay, 'undo-dates');", "      await this.save(stay, 'undo-dates');\n      await this.bank.giveBack(`stay-${stay.id}`);\n      return;"]),
      ],
    },
    {
      file: "stays/leader.ts",
      async probe() {
        // Банк списал, а ответить не успел.
        await setBank({ plan: ["поздно"] });
        const bank = await begin(7);
        const paid = await over(bank);
        const spent = await stayProblem([bank]);
        if (spent) return [`  Банк списал деньги и не ответил.\n${spent}`];
        if (paid !== "done") return ["  Банк списал деньги и не ответил, хотя через секунду уже работал. А гостя не поселили: молчание приняли за отказ."];

        // Замок выдал код, а ответить не успел.
        await setLocks({ plan: ["поздно"] });
        const lock = await begin(8);
        const open = await over(lock);
        const spare = await stayProblem([lock]);
        if (spare) return [`  Сервис замков выдал код и не ответил. Его попросили ещё раз.\n${spare}`];
        if (open !== "done") return ["  Сервис замков выдал код и не ответил, хотя через секунду уже работал. А гостя не поселили: молчание приняли за отказ."];

        // То же, но код был последний: на вторую просьбу сервис честно скажет «кодов нет», даже если прежний погасить.
        await setLocks({ left: 1, plan: ["поздно", "пусто"] });
        const last = await begin(11);
        const end = await over(last);
        const free = await stayProblem([last]);
        if (free) return [`  Сервис замков выдал последний код и не ответил. На повторную просьбу он сказал «свободных кодов нет», и это правда: последний ушёл нам же.\n${free}`];
        if (end !== "done" && (await lockBook()).calls.some(({ what }) => what === "DELETE")) return ["  Код для гостя был готов, потерялся только ответ. Ведущий погасил этот код и попросил новый, а новых не оказалось. Гостю отказали, хотя минуту назад всё было сделано. Сначала спросите, какой код действует, и берите его."];
        if (end !== "done") return ["  Сервис замков выдал нам последний код и не ответил. Мы решили, что кодов нет, и отказали гостю, хотя код для него готов."];

        // Ответ пришёл, а записать код не успели: ведущего убили. Новый о прежней просьбе ничего не знает.
        await setLocks({ left: 100, plan: [] });
        await slowDown("UPDATE ON stays FOR EACH ROW WHEN (NEW.state = 'done')");
        const cut = await begin(15);
        await until(async () => (await liveCodes(cut)).length > 0, 5000, 20);
        await killInSave();
        const next = await over(cut, 7000);
        if (next !== "done") return [`  Сервис замков выдал код, и тут ведущего убили: записать код он не успел. Его запустили снова, прошло семь секунд: состояние ${named(next)}.`];
        const second = await stayProblem([cut]);
        if (second) return [`  Сервис замков выдал код, и тут ведущего убили: записать код он не успел. Новый ведущий о прежней просьбе ничего не знает.\n${second}`];

        // Сервис молчит и на вопрос: ведущий ждёт, а не гадает.
        await setLocks({ mode: "молчит" });
        const quiet = await begin(12);
        await until(async () => (await stayRow(quiet)).state === "paid", 4000, 40);
        await sleep(1200);
        await setLocks({ mode: "отвечает" });
        if ((await over(quiet)) !== "done") return [`  Сервис замков помолчал секунду и ожил, а гостя не поселили: состояние ${named((await stayRow(quiet)).state)}.`];
        return [await stayProblem([quiet])];
      },
      right: [
        // Взять любой из действующих, хоть последний.
        swap(["  const [known] = await this.locks.find(ref);\n  return known ?? this.locks.issue(ref);", "  const codes = await this.locks.find(ref);\n  if (codes.length === 0) return this.locks.issue(ref);\n  return codes.at(-1)!;"]),
      ],
      wrong: [
        // Спрашивают только после отказа: два кода.
        swap(["  const [known] = await this.locks.find(ref);\n  return known ?? this.locks.issue(ref);", "  try {\n    return await this.locks.issue(ref);\n  } catch (error) {\n    const [known] = await this.locks.find(ref);\n    if (known) return known;\n    throw error;\n  }"]),
        // Погасить то, что могло остаться, и попросить новый: рабочий код пропал, а нового могут не дать.
        swap(["  const [known] = await this.locks.find(ref);\n  return known ?? this.locks.issue(ref);", "  await this.locks.revoke(ref);\n  return this.locks.issue(ref);"]),
        // Спросили, а ответ не использовали.
        swap(["  const [known] = await this.locks.find(ref);\n  return known ?? this.locks.issue(ref);", "  await this.locks.find(ref);\n  return this.locks.issue(ref);"]),
        // Имя у каждой просьбы своё: старый код не найти.
        swap(["await this.codeFor(`stay-${stay.id}`)", "await this.codeFor(`stay-${stay.id}-${Date.now()}`)"]),
      ],
    },
    {
      file: "stays/leader.ts",
      async probe() {
        const none = await lateCount();
        if (none !== 0) return [`  Операций ещё не было, а /health/stays говорит late: ${JSON.stringify(none)}. Должен быть ноль.`];

        // Замок выдал код, не ответил и замолчал совсем. Срок выходит.
        await setLocks({ plan: ["поздно"] });
        const stuck = await begin(7);
        await until(async () => (await liveCodes(stuck)).length > 0, 5000, 20);
        await setLocks({ mode: "молчит" });
        await hurry(stuck);
        const turned = await reaches(stuck, ["undo-code", "undo-money", "undo-dates", "cancelled"], 6000);
        if (["paid", "dates-held"].includes(turned)) return [`  Срок операции вышел, сервис замков молчит, прошло шесть секунд. А она всё стоит: состояние ${named(turned)}. Гость у двери до сих пор не знает, ждать ли ему.`];
        await sleep(1500);
        const [money] = await chargesOf(stuck);
        if (money.returned) return ["  Срок вышел, сервис замков молчит. Ведущий вернул деньги, а код от двери, о котором мы так и не узнали, действует: гость живёт бесплатно. Сначала погасите код, потом возвращайте деньги."];
        const seen = await lateCount();
        if (seen !== 1) return [`  Операция не кончилась, хотя срок у неё вышел. А /health/stays говорит late: ${JSON.stringify(seen)}, должна быть одна.`];
        await setLocks({ mode: "отвечает" });
        const closed = await over(stuck);
        if (closed !== "cancelled") return [`  Срок вышел, и сервис замков снова отвечает. Прошло шесть секунд, а операция не закончилась: состояние ${named(closed)}.`];
        const rest = await stayProblem([stuck]);
        if (rest) return [`  Срок вышел, и сервис замков снова отвечает.\n${rest}`];

        // Банк списал и замолчал: знать об этом нельзя, а вернуть надо.
        await setBank({ plan: ["поздно"] });
        const secret = await begin(8);
        await charged(secret);
        await setBank({ mode: "молчит" });
        await hurry(secret);
        await sleep(1500);
        await setBank({ mode: "отвечает" });
        await over(secret);
        const kept = await stayProblem([secret]);
        if (kept) return [`  Банк списал деньги, не ответил и замолчал, а срок операции вышел.\n${kept}`];

        // Даты заняли, а записать это не успели. Потом все проспали срок.
        await slowDown("UPDATE ON stays FOR EACH ROW WHEN (NEW.state = 'dates-held')");
        const held = await begin(15);
        await killInSave(() => hurry(held));
        const gone = await over(held, 7000);
        if (gone !== "cancelled") return [`  Срок вышел в самом начале, на занятых датах. Прошло семь секунд, а операция не отменена: состояние ${named(gone)}.`];
        const nights = await stayProblem([held]);
        if (nights) return [`  Ведущий занял даты, и его убили: записать этого он не успел, в базе по-прежнему new. Потом вышел срок.\n${nights}`];

        // Все спали, пока шёл срок. Проснулись — поздно выдавать код.
        await setLocks({ hold: true });
        const asleep = await begin(11);
        await onLocks();
        await worker("kill", 1);
        await setLocks({ hold: false });
        await hurry(asleep);
        await setWorkers(1);
        if ((await over(asleep, 7000)) === "done") return ["  Срок вышел, пока исполнитель не работал. Он вернулся и выдал код, хотя гость уже давно ушёл. Срок проверяют до шага."];
        const after = await lateCount();
        if (after !== 0) return [`  Все операции закончились, а /health/stays говорит late: ${JSON.stringify(after)}.`];

        // Вечер пятницы: сорок броней и все поломки сразу.
        const mess = ["отвечает", "поздно", "отвечает", "отказывает", "отвечает", "молчит"];
        const plan = range(0, 18).map((i) => mess[i % mess.length]);
        await setBank({ delay: 20, plan, closed: ["card-105", "card-117", "card-131"] });
        await setLocks({ delay: 20, plan: [...plan, "пусто", "пусто"] });
        await setWorkers(4);
        const evening = [];
        for (const flat of range(101, 40)) evening.push(await begin(flat));
        await sleep(600);
        await worker("kill", 2);
        await setWorkers(4);
        const finished = await until(async () => (await query("SELECT count(*)::integer AS n FROM stays WHERE id = ANY($1) AND state NOT IN ('done', 'cancelled')", [evening]))[0].n === 0, 25_000, 200);
        const sum = await stayProblem(evening);
        if (sum) return [`  Сорок броней, и у банка, и у замков всё подряд: сбои, тишина, потерянные ответы, отказы.${finished ? "" : " Прошло двадцать пять секунд."}\n${sum}`];
        const settled = (await query("SELECT count(*)::integer AS n FROM stays WHERE id = ANY($1) AND state = 'done'", [evening]))[0].n;
        if (settled < 15) return [`  Из сорока гостей поселили ${settled}. Сбои были короткими, большинство можно было довести до конца.`];
        return [];
      },
      right: [
        // Отказ и срок ведут назад одной дорогой, самой длинной: лишний обратный шаг безвреден.
        swap(["  'dates-held': 'undo-money',\n  paid: 'undo-code',", "  'dates-held': 'undo-code',\n  paid: 'undo-code',"]),
      ],
      wrong: [
        // Срока нет: операция ждёт, пока не кончатся попытки.
        swap(["  if (stay.late && turn) return this.save(stay, turn);\n", ""]),
        // Деньги вернули, о коде не подумали.
        swap(["  paid: 'undo-code',", "  paid: 'undo-money',"]),
        // На new отменять будто бы нечего.
        swap(["  new: 'undo-dates',", "  new: 'cancelled',"]),
        // О списании, на которое не ответили, забыли.
        swap(["  'dates-held': 'undo-money',", "  'dates-held': 'undo-dates',"]),
        // Срок проверяют только после неудачи: проспавший выдаёт код.
        (solution) => solution.replace("  if (stay.late && turn) return this.save(stay, turn);\n", "").replace("    const back = IF_REFUSED[stay.state];\n", "    const back = stay.late ? turn : IF_REFUSED[stay.state];\n").replace("if (!(error instanceof Hopeless) || !back)", "if ((!(error instanceof Hopeless) && !stay.late) || !back)"),
        // Считают и те, что давно закончились.
        swap(["WHERE state NOT IN ('done', 'cancelled') AND deadline < now()", "WHERE deadline < now()"]),
        // Код не погасили: сервис молчит, и ладно.
        swap(["await this.locks.revoke(`stay-${stay.id}`);", "await this.locks.revoke(`stay-${stay.id}`).catch(() => {});"]),
      ],
    },
  ],
};
