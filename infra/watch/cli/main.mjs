// Команда лаборатории: lab <команда> [урок] [задание], в терминале дежурного.
import { existsSync } from "node:fs";
import { begin, checkTask, demandLesson, doctor, firstError, lessons, loadLesson, prepare, readSolution, settle } from "./check.mjs";
import { currentLesson, startedAt } from "./folder.mjs";
import { calm, door, logs, PROGRAMS, Stop } from "./world.mjs";

const HELP = `Команды лаборатории:

  lab start 3-1        подготовить папку ~/breakfast и базу к уроку 3-1; ею же возвращают урок к началу
  lab check 3-1        проверить все задания урока, lab check 3-1 2 — только второе
  lab solution 3-1 2   показать решение второго задания
  lab status           какой урок открыт и какие программы работают
  lab log menu         последние строки журнала программы menu; lab log base delete — только те, где есть это слово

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
  await doctor();
  const config = await loadLesson(lesson);
  if (config.long) console.log(config.long);
  const kept = await begin(lesson);
  if (kept) console.log(`Прежние файлы лежат в ~/breakfast/${kept}.`);
  await settle();
  await calm();
  console.log(`Урок ${lesson} «${config.title}» готов.${config.ready ? `\n${config.ready}` : ""}`);
}

async function check(lesson, taskArg) {
  await doctor();
  const config = await loadLesson(lesson);
  demandLesson(lesson);
  const numbers = taskArg ? [getTask(config, taskArg)] : config.tasks.map((_, index) => index + 1);
  await prepare(config, console.log);
  let solved = 0;
  for (const number of numbers) {
    const task = config.tasks[number - 1];
    if (task.note) console.log(`${number}. ${task.note}`);
    // Сбой на одном задании не должен прятать результаты остальных.
    const problems = await checkTask(task).catch((error) => {
      if (error instanceof Stop) throw error;
      return [`  Проверка не смогла закончить: ${process.env.LAB_DEBUG ? error.stack : error.message}`];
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

async function status() {
  await doctor();
  const lesson = currentLesson();
  console.log(lesson ? `Открыт урок ${lesson}.` : "Урок не начат: lab start 3-1");
  for (const name of [...PROGRAMS, "base", "jaeger"]) {
    const { ready, said: words } = await door(name);
    const said = name === "base" && !existsSync("/data/main/PG_VERSION") ? "папки с данными /data/main нет" : words;
    console.log(`  ${name.padEnd(8)} ${ready ? "работает" : "не работает"}${ready || !said ? "" : `\n${firstError(said).replace(/^/gm, "  ")}`}`);
  }
}

/** Нули в конце VictoriaLogs отбрасывает: «.599Z» раньше, чем «.599001Z», хотя по буквам наоборот. */
const moment = ({ _time }) => _time.slice(0, -1).padEnd(30, "0");
async function showLog(name, word = "") {
  const known = [...PROGRAMS, "base", "jaeger"];
  if (!known.includes(name)) throw new Stop(`Чей журнал показать: ${known.join(", ")}? Например: lab log menu`);
  const rows = (await logs(`{program="${name}"}`, Math.max(startedAt(), Date.now() - 24 * 3_600_000))).sort((a, b) => moment(a).localeCompare(moment(b)))
    .filter((row) => JSON.stringify(row).toLowerCase().includes(word.toLowerCase())).slice(-15);
  if (rows.length === 0) console.log(`С начала урока ${name} ничего${word && ` со словом «${word}»`} не записала.`);
  for (const { _time, _stream, _stream_id, _msg, program, level, stack, ...fields } of rows) {
    // У базы своё время в каждой строке, с поясом.
    if (name === "base") { console.log(_msg); continue; }
    const details = Object.entries(fields).map(([key, value]) => `${key}=${value}`).join(" ");
    console.log(`${new Date(_time).toLocaleTimeString("ru")} ${level.padEnd(5)} ${_msg}${details && `  ${details}`}`);
  }
}

const [command, first, second, third] = process.argv.slice(2);
const checking = command === "check" || command === "selftest";
// Прервали проверку — всё сломанное ею возвращается на место.
process.once("SIGINT", async () => { if (checking) await calm().catch(() => {}); process.exit(130); });
try {
  let ok = true;
  if (command === "start") await start(getLesson(first));
  else if (command === "check") ok = await check(getLesson(first), second);
  else if (command === "status") await status();
  else if (command === "log") await showLog(first, second);
  else if (command === "solution") {
    const lesson = getLesson(first);
    console.log(readSolution(lesson, getTask(await loadLesson(lesson), second)));
  } else if (command === "selftest") {
    await doctor();
    ok = await (await import("./selftest.mjs")).selftest(first && getLesson(first), second && Number(second), Number(third ?? 1));
  } else {
    if (command && command !== "help") console.log(`Команды «${command}» нет.\n`);
    console.log(HELP);
  }
  process.exitCode = ok ? 0 : 1;
} catch (error) {
  if (error instanceof Stop && !process.env.LAB_DEBUG) console.log(error.message);
  else console.error(process.env.LAB_DEBUG ? error : `Ошибка: ${error.message}`);
  process.exitCode = 1;
}
if (checking) await calm().catch(() => {});
process.exit();
