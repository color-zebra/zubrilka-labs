export const LAB = "/usr/lib/lab";
export const ROLES = ["names", "door", "app", "new"];
export const NET = process.env.LAB_NET ?? "10.77.0";
export const ADDRESS = { laptop: `${NET}.5`, names: `${NET}.53`, door: `${NET}.10`, app: `${NET}.20`, new: `${NET}.30` };
/** Самопроверка гоняет урок по часам быстрее: срок записи об имени — секунды, а не минуты. */
export const FAST = Boolean(process.env.LAB_FAST);

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function until(ask, ms, pause = 100) {
  const end = Date.now() + ms;
  for (;;) {
    if (await ask()) return true;
    if (Date.now() > end) return false;
    await sleep(pause);
  }
}

/** Понятная человеку причина остановки — без стека. */
export class Stop extends Error {}
