// Команда лаборатории: docker compose run --rm lab <команда> [урок] [задание]
import { readFileSync } from "node:fs";
import { calm, checkTask, cleanOutside, cleanQueue, freshServer, hasWorkers, loadLesson, solutionFile } from "./check.mjs";
import { lessons, makeDir, putCode } from "./code.mjs";
import { currentLesson, openDatabase } from "./db.mjs";
import { keeper, neighbors, setNeighbor } from "./http.mjs";
import { NO_SERVER, Stop, WORKSPACE } from "./world.mjs";

const HELP = `Команды лаборатории (перед каждой — docker compose run --rm lab):

  start 1-2        подготовить базу и код сервера к уроку 1-2
  check 1-2        проверить все задания урока, check 1-2 3 — только третье
  solution 1-2 3   показать решение третьего задания
  reset            вернуть урок к началу: и базу, и код

  build            проверить типы и границы модулей (уроки 2-*)
  test             запустить ваши тесты из workspace/server/tests (уроки 2-*); test price — только price.test.ts
  load обычная     дать нагрузку; без названия — список (уроки 1-*)
  profile          10 секунд записывать, чем занят поток сервера; profile день — вместе с нагрузкой
  heap             снять снимок кучи; heap сравнить — разница двух последних; heap очистить — удалить все
  stop-server      попросить сервер остановиться и посмотреть, как он это сделает
  addresses молчит переключить чужой сервис: отвечает, молчит, замолкает, обрывает, отказывает
  mail молчит      то же для почты

  checkout 7 1000  принять квартиру у гостя с бронью 7 и удержать 1000 рублей (уроки 3-*)
  release 7        хозяин передумал удерживать: вернуть остаток
  jobs             что в таблице заданий
  retry 3          запустить задание с разбора заново
  bank             книга банка; bank молчит — переключить: отвечает, медлит, молчит, отказывает, поздно;
                   bank события дважды — как он рассказывает о возвратах; bank закрыть 7 — закрыть карту гостя с бронью 7
  mail             кому какие письма ушли (уроки 3-*, 4-* и 5-*)
  queue            что в очереди BullMQ (урок 3-5)
  stay 7           поздний гость бронирует квартиру 7 (урок 3-6); stays — что с операциями
  locks            какие коды выдал сервис замков; locks молчит — переключить: отвечает, молчит, отказывает, поздно, пусто
  redis упал       оборвать связь с Redis; redis работает — вернуть
  thief 2          вор: атака из второго задания урока и её итог; без номера — все по очереди (уроки 4-*)
  send POST /codes phone=+79000000001
                   один запрос своими руками; from=5.5.5.5 — с другого адреса; в уроках 5-* as=guest7 — от гостя 7
  sms              счёт от службы SMS (уроки 4-*)
  pay              книга платёжного сервиса (уроки 5-*); pay молчит — переключить: отвечает, молчит, дважды, раньше, поздно, отказывает
  later 5          прошло пять минут: брони и платежи стали старше (уроки 5-*)
  books            две книги рядом: наши платежи и книга платёжного сервиса (уроки 5-*)
  cases            дела, которые сервер завёл для поддержки (уроки 5-*)
  photos           фото квартир и файлы в хранилище (с урока 5-5)
  day              один день «Ключа»: сорок гостей и все поломки сразу (урок 5-6)
  workers          что с исполнителями; workers 2 — держать двоих; workers убить, заморозить, разбудить, остановить

Уроки: ${lessons.join(", ")}`;

function getLesson(value) {
  if (lessons.includes(value)) return value;
  throw new Stop(`${value ? `Урока «${value}» нет.` : "Назовите урок."} Есть: ${lessons.join(", ")}.`);
}

function getTask({ tasks }, value) {
  const number = Number(value);
  if (Number.isInteger(number) && tasks[number - 1]) return number;
  throw new Stop(`Назовите номер задания: от 1 до ${tasks.length}.`);
}

const fillStorage = async (lesson) => lesson === "5-5" && (await import("./storage.mjs")).seedStorage();

async function open(lesson) {
  // Сначала очередь: не поднят Redis — скажем сразу и ничего не тронем.
  const config = await loadLesson(lesson);
  await cleanQueue(config);
  await cleanOutside(lesson);
  if (hasWorkers(lesson)) await calm();
  await cleanQueue(config);
  await openDatabase(lesson, console.log);
  await fillStorage(lesson);
  await neighbors("reset", {}).catch(() => {});
  const saved = putCode(lesson);
  if (saved) console.log(`Ваш прежний код сервера сохранён: workspace/${saved}`);
  // Сервер потерял соединения со старой базой и помнит прошлую нагрузку: начинаем с чистого.
  if (!(await keeper("GET /state"))) return console.log(NO_SERVER);
  await keeper("POST /photos");
  const trouble = await freshServer();
  if (trouble) console.log(trouble);
}

async function start(lesson) {
  const { title } = await loadLesson(lesson);
  await open(lesson);
  console.log(`Урок ${lesson} «${title}» готов.\nКод сервера: workspace/server/src. Сервер: http://localhost:54400/health`);
}

async function reset() {
  const lesson = await currentLesson();
  if (!lesson) throw new Stop("Урок ещё не открыт. Сначала: lab start 1-1");
  await open(lesson);
  console.log(`Урок ${lesson} снова в начале.`);
}

async function check(lesson, taskArg) {
  const config = await loadLesson(lesson);
  const opened = await currentLesson();
  if (opened !== lesson) throw new Stop(`Сейчас открыт ${opened ? `урок ${opened}` : "никакой урок"}. Сначала: lab start ${lesson}`);
  const numbers = taskArg ? [getTask(config, taskArg)] : config.tasks.map((_, index) => index + 1);
  let solved = 0;
  for (const number of numbers) {
    // Сбой на одном задании не должен прятать результаты остальных.
    const problems = await checkTask(lesson, config.tasks[number - 1]).catch((error) => {
      if (error instanceof Stop) throw error;
      return [`  Проверка не смогла закончить: ${error.message}`];
    });
    if (problems.length > 0) console.log(`${number}. Пока нет.\n${problems.join("\n")}`);
    else {
      solved += 1;
      console.log(`${number}. Верно.`);
    }
  }
  if (numbers.length > 1) console.log(`\nРешено ${solved} из ${numbers.length}.`);
  // Проверки второго практикума меняют цены и скидки. Вернём базу к началу урока, чтобы на страницах было то, о чём пишет текст.
  // Проверки третьего убивают исполнителей и ссорят сервер с банком: вернём одного исполнителя и здоровый банк.
  if (!lesson.startsWith("1")) {
    if (hasWorkers(lesson)) await calm();
    await cleanQueue(config);
    await cleanOutside(lesson);
    await openDatabase(lesson);
    await fillStorage(lesson);
    await freshServer();
  }
  return solved === numbers.length;
}

const MODES = ["отвечает", "молчит", "замолкает", "обрывает", "отказывает"];
async function neighbor(service, name, mode) {
  const wanted = mode?.normalize("NFC");
  if (!MODES.includes(wanted)) throw new Stop(`Как работать сервису? Например: lab ${service} молчит. Варианты: ${MODES.join(", ")}.`);
  await setNeighbor(service, { mode: wanted });
  console.log(`${name} теперь ${wanted}.`);
}

/** День начинается с чистой базы и чистых книг, а после него всё остаётся: можно посмотреть lab books, mail и photos. */
async function runDay() {
  const { day } = await import("./day.mjs");
  const problems = await checkTask("5-6", { probe: () => day(console.log) });
  console.log(problems.length ? `\nНе сошлось: ${problems.length}.\n${problems.join("\n")}` : "\nДень сошёлся: каждый рубль и каждое письмо на своём месте.");
  return problems.length === 0;
}

async function redis(mode) {
  const works = { упал: false, работает: true }[mode?.normalize("NFC")];
  if (works === undefined) throw new Stop("Что сделать с Redis? Варианты: lab redis упал, lab redis работает.");
  await neighbors("redis", { works });
  console.log(works ? "Redis снова отвечает." : "Связь с Redis оборвана, новые соединения он не принимает.");
}

async function stopServer() {
  const result = await keeper("POST /stop");
  if (!result) throw new Stop("Сервер и так не работает. Журнал: docker compose logs server");
  console.log(`Серверу послан SIGTERM. Он ушёл через ${(result.ms / 1000).toFixed(1)} с, код выхода ${result.code}.`);
  if (result.killed) console.log("Сам он не ушёл: через 10 секунд его убили силой.");
  await freshServer();
  console.log("Сервер запущен снова.");
}

/** Приборы нужны, когда сервер болеет, сборка и тесты — когда он считает не то, а задания и банк — когда теряет дела. */
const ONLY = { load: "1", profile: "1", heap: "1", build: "2", test: "2", checkout: "3", release: "3", jobs: "3", retry: "3", bank: "3", workers: "3", queue: "3-5", thief: "4", send: "4", sms: "4", stay: "3-6", stays: "3-6", locks: "3-6", pay: "5", later: "5", books: "5", cases: "5", photos: "5", day: "5-6" };
async function checkPracticum(command) {
  const lesson = await currentLesson();
  if (command === "redis" && lesson && !(await loadLesson(lesson)).redis) throw new Stop(`Уроку ${lesson} Redis не нужен.`);
  // Исполнители и свой запрос нужны и пятому практикуму.
  const only = lesson?.startsWith("5") && ["send", "workers", "jobs"].includes(command) ? "5" : ONLY[command];
  if (!only || !lesson || lesson.startsWith(only)) return;
  throw new Stop(`Команда ${command} — для ${only.includes("-") ? `урока ${only}` : `уроков ${only}-*`}, а сейчас открыт урок ${lesson}: здесь она не нужна.`);
}

const [command, first, second, third] = process.argv.slice(2);
// В контейнере без посредника Node не замечает Ctrl+C.
process.once("SIGINT", () => process.exit(130));
try {
  makeDir(WORKSPACE);
  let ok = true;
  await checkPracticum(command);
  if (command === "start") await start(getLesson(first));
  else if (command === "check") ok = await check(getLesson(first), second);
  else if (command === "solution") {
    const lesson = getLesson(first);
    console.log(readFileSync(solutionFile(lesson, getTask(await loadLesson(lesson), second)), "utf8").trim());
  } else if (command === "reset") await reset();
  else if (command === "build") ok = await (await import("./build.mjs")).build();
  else if (command === "test") ok = await (await import("./tests.mjs")).test(first);
  else if (command === "load") ok = await (await import("./load.mjs")).load(first, second);
  else if (command === "profile") await (await import("./profile.mjs")).profile(first);
  else if (command === "heap") await (await import("./heap.mjs")).heap(first?.normalize("NFC"));
  else if (command === "stop-server") await stopServer();
  else if (command === "addresses") await neighbor("addresses", "Сервис адресов", first);
  else if (command === "mail" && !first && /^[34]/.test((await currentLesson()) ?? "")) await (await import("./gauges.mjs")).showMail();
  else if (command === "mail" && (await currentLesson())?.startsWith("5")) await (await import("./shop-commands.mjs")).mail(first?.normalize("NFC"));
  else if (command === "queue") await (await import("./redis.mjs")).showQueue();
  else if (command === "redis") await redis(first);
  else if (command === "mail") await neighbor("mail", "Почта", first);
  else if (command === "checkout") await (await import("./gauges.mjs")).checkOut(first, second);
  else if (command === "release") await (await import("./gauges.mjs")).release(first);
  else if (command === "retry") await (await import("./gauges.mjs")).retry(first);
  else if (command === "jobs") await (await import("./gauges.mjs")).showJobs();
  else if (command === "bank") await (await import("./gauges.mjs")).bank(first?.normalize("NFC"), second?.normalize("NFC"));
  else if (command === "thief") await (await import("./thief-commands.mjs")).thief(await currentLesson(), first);
  else if (command === "pay") await (await import("./shop-commands.mjs")).pay(first?.normalize("NFC"));
  else if (command === "later") await (await import("./shop-commands.mjs")).later(first);
  else if (command === "books") await (await import("./shop-commands.mjs")).books();
  else if (command === "cases") await (await import("./shop-commands.mjs")).cases();
  else if (command === "photos") await (await import("./shop-commands.mjs")).photos();
  else if (command === "day") ok = await runDay();
  else if (command === "send" && (await currentLesson())?.startsWith("5")) await (await import("./shop-commands.mjs")).send(process.argv.slice(3));
  else if (command === "send") await (await import("./thief-commands.mjs")).send(process.argv.slice(3));
  else if (command === "sms") await (await import("./thief-commands.mjs")).showBill();
  else if (command === "workers") await (await import("./gauges.mjs")).workers(first?.normalize("NFC"), second);
  else if (command === "locks") await (await import("./gauges.mjs")).locks(first?.normalize("NFC"));
  else if (command === "stay") await (await import("./gauges.mjs")).stay(first);
  else if (command === "stays") await (await import("./gauges.mjs")).stays();
  else if (command === "selftest") {
    if (first?.normalize("NFC") === "отпечатки") console.log((await import("./sums.mjs")).countSums().join("\n"));
    else ok = await (await import("./selftest.mjs")).selftest(/^[12345]$/.test(first) ? first : first && getLesson(first), second && Number(second), Number(third ?? 1));
  }
  else {
    if (command && command !== "help") console.log(`Команды «${command}» нет.\n`);
    console.log(HELP);
  }
  process.exitCode = ok ? 0 : 1;
} catch (error) {
  if (error instanceof Stop && !process.env.LAB_DEBUG) console.log(error.message);
  else console.error(process.env.LAB_DEBUG ? error : `Ошибка: ${error.message}`);
  process.exitCode = 1;
}
process.exit();
