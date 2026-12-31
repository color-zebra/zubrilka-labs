export const LAB = "/lab";
export const WORKSPACE = `${LAB}/workspace`;
/** Папка с кодом и правилами ученика. */
export const SERVER = `${WORKSPACE}/server`;

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Понятная человеку причина остановки — без стека. */
export class Stop extends Error {}

/** Ждёт, пока условие выполнится. false — не дождались. */
export async function until(condition, ms, step = 25) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await condition()) return true;
    await sleep(step);
  }
  return false;
}

/** Срок с запасом: на занятой машине всё медленнее, и верное решение не должно от этого падать. */
export const limit = (ms) => ms * Number(process.env.LAB_SLOW ?? 1);

/** 1 вопрос, 2 вопроса, 5 вопросов. */
export function count(n, one, few, many) {
  const tens = n % 100;
  const ones = n % 10;
  const word = tens > 10 && tens < 20 ? many : ones === 1 ? one : ones > 1 && ones < 5 ? few : many;
  return `${n} ${word}`;
}

/** 1 токен, 2 токена, 5 токенов. */
export const tokens = (count) => `${count} ${{ one: "токен", few: "токена" }[new Intl.PluralRules("ru").select(count)] ?? "токенов"}`;
