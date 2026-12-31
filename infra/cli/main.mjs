// Команда лаборатории: lab <команда> [урок] [задание], на ноутбуке дежурного.
import { checkTask, currentLesson, lessons, loadLesson, readSolution } from "./check.mjs";
import { doctor, night, reset } from "./machines.mjs";
import { describePhones } from "./phones.mjs";
import { Stop } from "./world.mjs";

const HELP = `Команды лаборатории:

  lab start 1-2        подготовить машины к уроку 1-2; им же возвращают урок к началу
  lab check 1-2        проверить все задания урока, lab check 1-2 3 — только третье
  lab solution 1-2 3   показать решение третьего задания
  lab night            промотать ночь: на всех машинах выполнится всё, что стоит в расписании
  lab phones           урок 1-3: куда ходят телефоны горничных и что у них не получилось

На машины заходят так: ssh app, ssh door, ssh names, ssh new. Обратно — exit.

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
  const { title, ready } = await loadLesson(lesson);
  console.log("Возвращаю машины к началу урока…");
  await reset(lesson);
  console.log(`Урок ${lesson} «${title}» готов.${ready ? `\n${ready}` : ""}`);
}

async function check(lesson, taskArg) {
  await doctor();
  const config = await loadLesson(lesson);
  const opened = await currentLesson();
  if (opened !== lesson) throw new Stop(`${opened ? `Сейчас открыт урок ${opened}` : "Урок ещё не начат"}. Сначала: lab start ${lesson}`);
  const numbers = taskArg ? [getTask(config, taskArg)] : config.tasks.map((_, index) => index + 1);
  let solved = 0;
  for (const number of numbers) {
    const task = config.tasks[number - 1];
    if (task.note) console.log(`${number}. ${task.note}`);
    // Сбой на одном задании не должен прятать результаты остальных.
    const problems = await checkTask(task).catch((error) => {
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

const [command, first, second, third] = process.argv.slice(2);
process.once("SIGINT", () => process.exit(130));
try {
  let ok = true;
  if (command === "start") await start(getLesson(first));
  else if (command === "check") ok = await check(getLesson(first), second);
  else if (command === "solution") {
    const lesson = getLesson(first);
    console.log(readSolution(lesson, getTask(await loadLesson(lesson), second)));
  } else if (command === "night") {
    await doctor();
    for (const { role, said } of await night()) console.log(`${role}:\n${said.replace(/^/gm, "  ")}`);
    console.log("Наступило утро.");
  } else if (command === "phones") console.log(describePhones());
  else if (command === "selftest") {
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
process.exit();
