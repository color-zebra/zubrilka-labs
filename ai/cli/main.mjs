// Команда лаборатории: docker compose run --rm lab <команда> [урок] [задание]
import { existsSync } from "node:fs";
import { checkTask } from "./check.mjs";
import { lessonOf, lessons, loadLesson, openLesson, readMine, readSolution } from "./code.mjs";
import { SERVER, Stop } from "./world.mjs";

const HELP = `Команды лаборатории (перед каждой — docker compose run --rm lab):

  models           скачать модели, это нужно один раз
  start 1-2        положить код урока 1-2 в workspace/server
  check 1-2        проверить все задания урока, check 1-2 3 — только третье
  solution 1-2 3   показать решение третьего задания

Поговорить с настоящей моделью через ваш сервер:

  ask "вопрос"     спросить помощника; ask "вопрос" Лида — от имени жильца (с урока 1-2)
  letter           послать ему длинное письмо жильца
  parse 1          разобрать объявление: 1, 2, 3 или свой текст в кавычках
  find "вопрос"    показать, какие куски нашёл поиск (с урока 1-2)
  search           проверить поиск на 36 вопросах; search слова — вместе с поиском по словам (с урока 1-2)
  judge            хорош ли судья: сверка с разметкой человека (с урока 1-3)
  release          можно ли выпускать новую версию помощника (с урока 1-3)
  assistant "просьба"  чужой ассистент с вашими инструментами; assistant "просьба" Лида (с урока 1-4)
  visits Лида      просмотры и предложения жильца; visits Лида 1 — подтвердить первое (с урока 1-4)
  night            ночная смена агента: продолжить; night новая — начать новую (с урока 1-5)
  bill             сколько работала модель и как часто звали человека (с урока 1-6)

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

async function start(lesson) {
  const { title } = await loadLesson(lesson);
  const saved = await openLesson(lesson);
  if (saved) console.log(`Ваш прежний код сохранён: workspace/${saved}`);
  console.log(`Урок ${lesson} «${title}» готов. Код сервера: workspace/server/src`);
}

async function check(lesson, taskArg) {
  const config = await loadLesson(lesson);
  if (!existsSync(`${SERVER}/src`)) throw new Stop(`Кода сервера ещё нет. Сначала: lab start ${lesson}`);
  const files = readMine();
  const missing = config.tasks.map(({ file }) => file).find((file) => !files[`src/${file}`]);
  if (missing) throw new Stop(`В workspace/server/src нет файла ${missing}. Открыт другой урок? Сначала: lab start ${lesson}`);
  const numbers = taskArg ? [getTask(config, taskArg)] : config.tasks.map((_, index) => index + 1);
  let solved = 0;
  for (const number of numbers) {
    // Сбой на одном задании не должен прятать результаты остальных.
    const problems = await checkTask(config.tasks[number - 1], files).catch((error) => [`Проверка не смогла закончить: ${process.env.LAB_DEBUG ? error.stack : error.message}`]);
    if (problems.length === 0) solved += 1;
    console.log(problems.length === 0 ? `${number}. Верно.` : `${number}. Пока нет.\n${problems.join("\n").replace(/^/gm, "   ")}`);
  }
  if (numbers.length > 1) console.log(`\nРешено ${solved} из ${numbers.length}.`);
  const opened = lessonOf(files);
  if (solved < numbers.length && opened > lesson) console.log(`\nВ папке сейчас код урока ${opened}, он ушёл дальше урока ${lesson}. Пройти урок ${lesson} заново: lab start ${lesson}. Ваш код сохранится рядом.`);
  return solved === numbers.length;
}

const [command, first, second, third] = process.argv.slice(2);
// В контейнере без посредника Node не замечает Ctrl+C.
process.once("SIGINT", () => process.exit(130));
try {
  let ok = true;
  const live = () => import("./live.mjs");
  if (command === "start") await start(getLesson(first));
  else if (command === "check") ok = await check(getLesson(first), second);
  else if (command === "solution") {
    const lesson = getLesson(first);
    console.log(readSolution(lesson, getTask(await loadLesson(lesson), second)));
  } else if (command === "models") await (await live()).models();
  else if (command === "ask") await (await live()).askLive(first, (await live()).whoIs(second));
  else if (command === "letter") await (await live()).letter();
  else if (command === "parse") await (await live()).parseLive(first);
  else if (command === "find") await (await live()).findLive(first, (await live()).whoIs(second));
  else if (command === "search") await (await live()).searchLive(first);
  else if (command === "judge") await (await live()).judgeLive();
  else if (command === "release") await (await live()).releaseLive();
  else if (command === "assistant") await (await import("./assistant.mjs")).assistant(first, (await live()).whoIs(second));
  else if (command === "visits") await (await live()).visitsLive(first, second);
  else if (command === "night") await (await live()).nightLive(first);
  else if (command === "bill") await (await live()).billLive();
  else if (command === "real") ok = await (await import("./real.mjs")).real();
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
