// Команда лаборатории: lab <команда> [урок] [задание], на ноутбуке дежурного.
import { checkTask, demandLesson, lessons, loadLesson, prepare, readSolution } from "./check.mjs";
import { base, deploy, doctor, morning, settle } from "./cluster.mjs";
import { layOut } from "./folder.mjs";
import { FLOWS, guests } from "./guests.mjs";
import { nightWithGuests } from "./night.mjs";
import { LAB, speakUp, Stop } from "./world.mjs";

const HELP = `Команды лаборатории:

  lab start 2-1        подготовить кластер и папку ~/tours к уроку 2-1; ею же возвращают урок к началу
  lab check 2-1        проверить все задания урока, lab check 2-1 3 — только третье
  lab solution 2-1 3   показать решение третьего задания
  lab guests price     урок 2-5: пустить поток гостей к price (или к api) и смотреть, что они видят
  lab pause            урок 2-5: база задумывается на полминуты
  lab night            урок 2-6: облако обновляет узел и выселяет с него всех

Каждая проверка начинается с чистого кластера: из него убирают всё, и deploy.sh выкатывает то, что лежит в ~/tours.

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
  const { title, ready, calm = 3000, yesterday, outside } = await loadLesson(lesson);
  const kept = layOut(lesson);
  if (kept) console.log(`Прежние файлы лежат в ~/tours/${kept}.`);
  console.log("Возвращаю кластер к началу урока…");
  if (yesterday) {
    // Вчера всё работало: поверх здорового состояния ложится сегодняшняя выкатка.
    await morning({ folder: `${LAB}/healthy`, wait: "60s", outside });
    await deploy();
  } else await morning({ outside });
  await settle(calm);
  console.log(`Урок ${lesson} «${title}» готов.${ready ? `\n${ready}` : ""}`);
}

async function check(lesson, taskArg) {
  await doctor();
  const config = await loadLesson(lesson);
  demandLesson(lesson);
  const numbers = taskArg ? [getTask(config, taskArg)] : config.tasks.map((_, index) => index + 1);
  console.log("Убираю всё из кластера и запускаю ваш deploy.sh…");
  speakUp();
  (await prepare(config)).forEach((line) => console.log(line));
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
  // Снаружи всё снова как в начале урока. Кто поднялся только ради проверки, теперь честно не готов.
  await config.outside?.(false);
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
  } else if (command === "guests") {
    if (!FLOWS[first]) throw new Stop(`К кому пустить гостей: ${Object.keys(FLOWS).join(" или ")}? Например: lab guests price`);
    await doctor();
    await guests(first);
  } else if (command === "pause") {
    await doctor();
    await base("sleep?ms=30000");
    console.log("База задумалась. Ближайшие полминуты она никому не отвечает.");
  } else if (command === "night") {
    await doctor();
    console.log("Ночь. Облако просит всех уйти с узла, это до двух минут…");
    const { done, left, seconds, answers, bad, last } = await nightWithGuests();
    console.log(done ? `Утро. Узел освобождали ${seconds} с.` : `Прошло ${seconds} с, а узел не освободился: ${left.join(", ")} выселить не дают.`);
    console.log(`Гости открывали главную страницу ${answers.length} раз, ошибку или страницу без цен увидели ${bad.length}.${last ? `\nПоследний увидел вот что: ${last}` : ""}`);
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
process.exit();
