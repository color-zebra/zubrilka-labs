// Как проверка меряет время и память. Чужой ноутбук бывает втрое медленнее, поэтому пределы времени считаются от его скорости.
import { get, keeper } from "./http.mjs";
import { sleep } from "./world.mjs";

let speed;
/** Во сколько раз эта машина медленнее той, на которой писали лабораторию; быстрее единицы не бывает. */
export function slowness() {
  if (speed) return speed;
  let best = Infinity;
  for (let i = 0; i < 5; i += 1) {
    const began = performance.now();
    let x = 0;
    for (let k = 0; k < 2e7; k += 1) x = (x * 31 + k) % 1000003;
    best = Math.min(best, performance.now() - began + (x < 0 ? 1 : 0));
  }
  speed = Math.max(1, best / REFERENCE);
  return speed;
}
/** Столько тот же счёт занимает на машине, где писали лабораторию. */
const REFERENCE = 60;

/** Предел в миллисекундах с поправкой на скорость этой машины. */
export const limit = (ms) => Math.round(ms * slowness());

const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];

/** Самое долгое ожидание соседа — гостя, который в это время открывает страницу квартиры. */
async function longestWait(work) {
  let going = true;
  const visits = [];
  const visitor = (async () => {
    for (let n = 1; going; n += 1) {
      visits.push(get(`/flats/${1 + (n * 7) % 400}`, { timeout: 60_000 }));
      await sleep(15);
    }
  })();
  await sleep(100);
  const result = await work();
  going = false;
  await visitor;
  const answers = await Promise.all(visits);
  const failed = answers.find(({ status }) => status !== 200);
  return { result, wait: failed ? Infinity : Math.max(...answers.map(({ ms }) => ms)), failed };
}

/** Сколько ждут соседи, пока идёт work. Повторяем трижды и берём лучший раз: у верного решения он хороший, у неверного плохи все. */
export async function neighborsWait(work, times = 3) {
  const quiet = [];
  for (let n = 1; n <= 15; n += 1) quiet.push((await get(`/flats/${n}`)).ms);
  const rounds = [];
  for (let i = 0; i < times; i += 1) {
    rounds.push(await longestWait(work));
    if (rounds.at(-1).wait < limit(80)) break;
  }
  const best = rounds.reduce((a, b) => (b.wait < a.wait ? b : a));
  return { ...best, quiet: Math.max(1, median(quiet)) };
}

/** Замечание, если соседи ждали; null — всё хорошо. */
export function complainAboutWait({ wait, quiet, failed }, when, allowed = 200) {
  if (failed) return `  Пока ${when}, страница квартиры не открылась: ${failed.status || failed.error}.`;
  if (wait <= limit(allowed)) return null;
  return `  Пока ${when}, страница квартиры открывалась ${wait} мс. В покое — ${quiet} мс.`;
}

/**
 * Прирост кучи, МБ на тысячу запросов. Первая тысяча — прогрев: в ней растёт и здоровый сервер. Считается вторая.
 * round(n) — один запрос или цепочка запросов с номером n.
 */
export async function growth(debug, round, { count = 1000, pause = 300 } = {}) {
  let n = 0;
  const batch = async () => {
    for (let i = 0; i < count; i += 25) await Promise.all(Array.from({ length: 25 }, () => round((n += 1))));
    await sleep(pause);
    return debug.heap();
  };
  await batch();
  const before = await batch();
  const after = await batch();
  return ((after - before) * 1000) / count;
}

/** Самая большая память процесса с запуска и сразу после него. */
export const peakMemory = async () => (await keeper("GET /memory")).peak;

/** Ждёт, пока условие выполнится; false — не дождались. */
export async function until(condition, ms, step = 50) {
  const end = Date.now() + ms;
  for (;;) {
    if (await condition()) return true;
    if (Date.now() > end) return false;
    await sleep(step);
  }
}
