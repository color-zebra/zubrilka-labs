// Команда лаборатории: docker compose run --rm lab <команда> [урок] [задание]
import { readFileSync } from "node:fs";
import { checkTask, freshServer, loadLesson, solutionFile } from "./check.mjs";
import { lessons, makeDir, putCode } from "./code.mjs";
import { currentLesson, openDatabase } from "./db.mjs";
import { keeper, neighbors, setNeighbor } from "./http.mjs";
import { NO_SERVER, Stop, WORKSPACE } from "./world.mjs";

const HELP = `Команды лаборатории (перед каждой — docker compose run --rm lab):

  start 1-2        подготовить базу и код сервера к уроку 1-2
  check 1-2        проверить все задания урока, check 1-2 3 — только третье
  solution 1-2 3   показать решение третьего задания
  reset            вернуть урок к началу: и базу, и код

  load обычная     дать нагрузку; без названия — список
  profile          10 секунд записывать, чем занят поток сервера; profile день — вместе с нагрузкой
  heap             снять снимок кучи; heap сравнить — разница двух последних; heap очистить — удалить все
  stop-server      попросить сервер остановиться и посмотреть, как он это сделает
  addresses молчит переключить чужой сервис: отвечает, молчит, замолкает, обрывает, отказывает
  mail молчит      то же для почты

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

async function open(lesson) {
  await openDatabase(lesson, console.log);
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
  return solved === numbers.length;
}

const MODES = ["отвечает", "молчит", "замолкает", "обрывает", "отказывает"];
async function neighbor(service, name, mode) {
  const wanted = mode?.normalize("NFC");
  if (!MODES.includes(wanted)) throw new Stop(`Как работать сервису? Например: lab ${service} молчит. Варианты: ${MODES.join(", ")}.`);
  await setNeighbor(service, { mode: wanted });
  console.log(`${name} теперь ${wanted}.`);
}

async function stopServer() {
  const result = await keeper("POST /stop");
  if (!result) throw new Stop("Сервер и так не работает. Журнал: docker compose logs server");
  console.log(`Серверу послан SIGTERM. Он ушёл через ${(result.ms / 1000).toFixed(1)} с, код выхода ${result.code}.`);
  if (result.killed) console.log("Сам он не ушёл: через 10 секунд его убили силой.");
  await freshServer();
  console.log("Сервер запущен снова.");
}

const [command, first, second, third] = process.argv.slice(2);
// В контейнере без посредника Node не замечает Ctrl+C.
process.once("SIGINT", () => process.exit(130));
try {
  makeDir(WORKSPACE);
  let ok = true;
  if (command === "start") await start(getLesson(first));
  else if (command === "check") ok = await check(getLesson(first), second);
  else if (command === "solution") {
    const lesson = getLesson(first);
    console.log(readFileSync(solutionFile(lesson, getTask(await loadLesson(lesson), second)), "utf8").trim());
  } else if (command === "reset") await reset();
  else if (command === "load") ok = await (await import("./load.mjs")).load(first, second);
  else if (command === "profile") await (await import("./profile.mjs")).profile(first);
  else if (command === "heap") await (await import("./heap.mjs")).heap(first?.normalize("NFC"));
  else if (command === "stop-server") await stopServer();
  else if (command === "addresses") await neighbor("addresses", "Сервис адресов", first);
  else if (command === "mail") await neighbor("mail", "Почта", first);
  else if (command === "selftest") ok = await (await import("./selftest.mjs")).selftest(first && getLesson(first), second && Number(second), Number(third ?? 1));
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
