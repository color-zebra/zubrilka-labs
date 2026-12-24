// Команда лаборатории: docker compose run --rm lab <команда> [урок] [задание]
import { spawnSync } from "node:child_process";
import { chownSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { currentLesson, lessons, openCheckpoint } from "./checkpoints.mjs";
import { checkTask, lessonFiles, loadLesson, readAnswer, solutionFile } from "./check.mjs";

const WORKSPACE = "/lab/workspace";
const HELP = `Команды лаборатории (перед каждой — docker compose run --rm lab):

  start 1-3       подготовить базу к уроку 1-3 и положить заготовки в workspace/1-3
  run 1-3 2       выполнить свой файл workspace/1-3/2.sql и показать вывод
  check 1-3       проверить все задания урока, check 1-3 2 — только второе
  solution 1-3 2  показать решение второго задания
  reset           вернуть базу к началу текущего урока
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
  if (!config) throw new Stop(`У урока ${lesson} пока нет заданий.`);
  return config;
}

const answerFile = (lesson, number) => `${WORKSPACE}/${lesson}/${number}.sql`;

/** Команда работает в контейнере от root; на Linux файлы должны достаться хозяину папки. */
function giveToOwner(path) {
  const { uid, gid } = statSync(WORKSPACE);
  try {
    chownSync(path, uid, gid);
  } catch {
    // На Windows и Mac прав Linux у папки нет — там это не нужно.
  }
}

function writeBlanks(lesson, config) {
  const dir = `${WORKSPACE}/${lesson}`;
  if (!existsSync(dir)) {
    mkdirSync(dir);
    giveToOwner(dir);
  }
  for (const [index, task] of config.tasks.entries()) {
    const file = answerFile(lesson, index + 1);
    if (existsSync(file)) continue;
    const text = task.text.trim().split("\n").map((line) => `-- ${line.trim()}`.trimEnd()).join("\n");
    writeFileSync(file, `-- Урок ${lesson}, задание ${index + 1}\n${text}\n\n`);
    giveToOwner(file);
  }
  if (!existsSync(lessonFiles(lesson))) return;
  for (const name of readdirSync(lessonFiles(lesson))) {
    if (existsSync(`${dir}/${name}`)) continue;
    copyFileSync(`${lessonFiles(lesson)}/${name}`, `${dir}/${name}`);
    giveToOwner(`${dir}/${name}`);
  }
}

async function start(lesson) {
  const config = await loadLesson(lesson);
  await openCheckpoint(lesson, console.log);
  if (config) writeBlanks(lesson, config);
  console.log(`База готова к уроку ${lesson}${config ? ` «${config.title}»` : ""}.`);
  if (config) console.log(`Ваши файлы: workspace/${lesson}. Веб-интерфейс: http://localhost:54380`);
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
    const { skipped, problems } = await checkTask(lesson, config, number, answerFile(lesson, number)).catch((error) => ({
      problems: [`  Проверка не смогла закончить: ${error.message}`],
    }));
    if (skipped) console.log(`${number}. Файл workspace/${lesson}/${number}.sql пока пустой.`);
    else if (problems) {
      console.log(`${number}. Пока нет.\n${problems.join("\n")}`);
      if (config.tasks[number - 1].kind !== "query") {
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
  const number = getTask(await getLessonConfig(lesson), taskArg);
  const file = answerFile(lesson, number);
  if (!readAnswer(file)) throw new Stop(`Файл workspace/${lesson}/${number}.sql пока пустой.`);
  await requireOpened(lesson);
  // Файл выполняется целиком или никак (-1): после ошибки в середине база остаётся прежней.
  return psql(["-1", "-v", "ON_ERROR_STOP=1", "-f", file]);
}

async function solution(lesson, taskArg) {
  const number = getTask(await getLessonConfig(lesson), taskArg);
  console.log(readFileSync(solutionFile(lesson, number), "utf8").trim());
}

async function reset() {
  const lesson = await currentLesson();
  if (!lesson) throw new Stop("База ещё не подготовлена. Сначала: lab start 1-1");
  await openCheckpoint(lesson, console.log);
  console.log(`База снова в начале урока ${lesson}. Ваши файлы не тронуты.`);
}

const [command, first, second] = process.argv.slice(2);
try {
  let ok = true;
  if (command === "start") await start(getLesson(first));
  else if (command === "check") ok = await check(getLesson(first), second);
  else if (command === "run") ok = await run(getLesson(first), second);
  else if (command === "solution") await solution(getLesson(first), second);
  else if (command === "reset") await reset();
  else if (command === "psql") ok = psql(process.argv.slice(3));
  else if (command === "selftest") ok = await (await import("./selftest.mjs")).selftest();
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
