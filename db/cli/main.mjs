// Команда лаборатории: docker compose run --rm lab <команда> [урок] [задание]
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { checkpoints, currentLesson, lessons, openCheckpoint } from "./checkpoints.mjs";
import { checkTask, FILES, languageOf, lessonFiles, loadLesson, looksAtBase, readAnswer, solutionFile } from "./check.mjs";
import { runClickHouseFile } from "./clickhouse.mjs";
import { runLoader } from "./loader.mjs";
import { runMongo } from "./mongo.mjs";
import { runRedis } from "./redis.mjs";
import { giveToOwner, putServerCode } from "./server.mjs";

const WORKSPACE = FILES;
const HELP = `Команды лаборатории (перед каждой — docker compose run --rm lab):

  start 1-3       подготовить базу к уроку 1-3 и положить заготовки в workspace/1-3
  run 1-3 2       выполнить свой файл workspace/1-3/2.sql и показать вывод
  check 1-3       проверить все задания урока, check 1-3 2 — только второе
  solution 1-3 2  показать решение второго задания
  reset           вернуть базу к началу текущего урока
  load кабинет    дать нагрузку на сервер или базу; без названия — список сценариев
  psql            консоль базы, выход — \\q

Уроки: ${lessons.join(", ")}`;

/** Понятная человеку причина остановки — без стека. */
class Stop extends Error {}

function getLesson(value) {
  if (lessons.includes(value)) return value;
  throw new Stop(`${value ? `Урока «${value}» нет.` : "Назовите урок."} Есть: ${lessons.join(", ")}.`);
}

function getTask(config, value) {
  const number = Number(value);
  if (Number.isInteger(number) && config.tasks[number - 1]) return number;
  throw new Stop(`Назовите номер задания: от 1 до ${config.tasks.length}.`);
}

async function getLessonConfig(lesson) {
  const config = await loadLesson(lesson);
  if (!config.tasks.length) throw new Stop(`В уроке ${lesson} проверять нечего: ответы — в самом уроке, под спойлерами.`);
  return config;
}

const answerName = (config, number) => `${number}.${languageOf(config.tasks[number - 1]).type}`;
const answerFile = (lesson, config, number) => `${WORKSPACE}/${lesson}/${answerName(config, number)}`;

function writeBlanks(lesson, config) {
  if (!config.tasks.length) return;
  const dir = `${WORKSPACE}/${lesson}`;
  if (!existsSync(dir)) {
    mkdirSync(dir);
    giveToOwner(dir, WORKSPACE);
  }
  for (const [index, task] of config.tasks.entries()) {
    const file = answerFile(lesson, config, index + 1);
    if (task.kind === "server" || existsSync(file)) continue;
    const { comment } = languageOf(task);
    const text = task.text.trim().split("\n").map((line) => `${comment} ${line.trim()}`.trimEnd()).join("\n");
    writeFileSync(file, `${comment} Урок ${lesson}, задание ${index + 1}\n${text}\n\n${task.blank ?? ""}`);
    giveToOwner(file, WORKSPACE);
  }
  if (!existsSync(lessonFiles(lesson))) return;
  for (const name of readdirSync(lessonFiles(lesson))) {
    if (existsSync(`${dir}/${name}`)) continue;
    copyFileSync(`${lessonFiles(lesson)}/${name}`, `${dir}/${name}`);
    giveToOwner(`${dir}/${name}`, WORKSPACE);
  }
}

function openServerCode(lesson) {
  const { server } = checkpoints.get(lesson);
  if (server.length === 0) return;
  const { saved } = putServerCode(WORKSPACE, server);
  if (saved) console.log(`Ваш прежний код сервера сохранён: workspace/${saved}`);
  console.log("Код сервера: workspace/server/src. Адрес: http://localhost:54300");
}

async function start(lesson) {
  const config = await loadLesson(lesson);
  await openCheckpoint(lesson, console.log);
  writeBlanks(lesson, config);
  openServerCode(lesson);
  console.log(`База готова к уроку ${lesson} «${config.title}».`);
  // Веб-интерфейс показывает Postgres: уроку, где все запросы к ClickHouse, он ни к чему.
  const web = config.tasks.every(({ kind }) => kind === "clickhouse") ? "" : " Веб-интерфейс: http://localhost:54380";
  if (config.tasks.some(({ kind }) => kind !== "server")) console.log(`Ваши файлы: workspace/${lesson}.${web}`);
}

async function requireOpened(lesson) {
  const opened = await currentLesson();
  if (opened === lesson) return;
  throw new Stop(`Сейчас база ${opened ? `открыта на уроке ${opened}` : "не подготовлена"}. Сначала: lab start ${lesson}`);
}

async function check(lesson, taskArg) {
  const config = await getLessonConfig(lesson);
  await requireOpened(lesson);
  const numbers = taskArg ? [getTask(config, taskArg)] : config.tasks.map((_, index) => index + 1);
  let solved = 0;
  for (const number of numbers) {
    // Сбой на одном задании не должен прятать результаты остальных.
    const { skipped, problems } = await checkTask(lesson, config, number, answerFile(lesson, config, number)).catch((error) => ({
      problems: [`  Проверка не смогла закончить: ${error.message}`],
    }));
    if (skipped) console.log(`${number}. Файл workspace/${lesson}/${answerName(config, number)} пока пустой.`);
    else if (problems) {
      console.log(`${number}. Пока нет.\n${problems.join("\n")}`);
      if (looksAtBase(config.tasks[number - 1])) {
        console.log(`  Проверка смотрит на базу. Если файл написан, но ещё не выполнен: lab run ${lesson} ${number}`);
      }
    }
    else {
      solved += 1;
      console.log(`${number}. Верно.`);
    }
  }
  if (numbers.length > 1) console.log(`\nРешено ${solved} из ${numbers.length}.`);
  return solved === numbers.length;
}

function psql(args) {
  return spawnSync("psql", args, { stdio: "inherit" }).status === 0;
}

async function run(lesson, taskArg) {
  const config = await getLessonConfig(lesson);
  const number = getTask(config, taskArg);
  const task = config.tasks[number - 1];
  if (task.kind === "server") {
    throw new Stop(`Задание ${number} — в коде сервера, workspace/server/src. Сохраните файл и выполните: lab check ${lesson} ${number}`);
  }
  await requireOpened(lesson);
  const file = answerFile(lesson, config, number);
  const answer = readAnswer(file);
  if (!answer) throw new Stop(`Файл workspace/${lesson}/${answerName(config, number)} пока пустой.`);
  if (task.kind === "redis") return runRedis(answer);
  if (task.kind === "mongo") return runMongo(answer);
  if (task.kind === "clickhouse") return runClickHouseFile(answer);
  if (task.kind === "script") return runLoader(file);
  // Файл выполняется целиком или никак (-1): после ошибки в середине база остаётся прежней.
  // Исключение — задания, где команды сами управляют транзакцией или в ней не работают.
  return psql([...(task.ownTransaction ? [] : ["-1"]), "-v", "ON_ERROR_STOP=1", "-f", file]);
}

async function solution(lesson, taskArg) {
  const number = getTask(await getLessonConfig(lesson), taskArg);
  console.log(readFileSync(solutionFile(lesson, number), "utf8").trim());
}

async function reset() {
  const lesson = await currentLesson();
  if (!lesson) throw new Stop("База ещё не подготовлена. Сначала: lab start 1-1");
  await openCheckpoint(lesson, console.log);
  openServerCode(lesson);
  console.log(`База снова в начале урока ${lesson}. Ваши файлы с заданиями не тронуты.`);
}

const [command, first, second, third] = process.argv.slice(2);
try {
  let ok = true;
  if (command === "start") await start(getLesson(first));
  else if (command === "check") ok = await check(getLesson(first), second);
  else if (command === "run") ok = await run(getLesson(first), second);
  else if (command === "solution") await solution(getLesson(first), second);
  else if (command === "reset") await reset();
  else if (command === "load") ok = await (await import("./load.mjs")).load(first, second);
  else if (command === "psql") ok = psql(process.argv.slice(3));
  else if (command === "selftest") ok = await (await import("./selftest.mjs")).selftest(first && getLesson(first), second && Number(second), Number(third ?? 1));
  else {
    if (command && command !== "help") console.log(`Команды «${command}» нет.\n`);
    console.log(HELP);
  }
  process.exitCode = ok ? 0 : 1;
} catch (error) {
  if (!(error instanceof Stop)) console.error(process.env.LAB_DEBUG ? error : `Ошибка: ${error.message}`);
  else console.log(error.message);
  process.exitCode = 1;
}
