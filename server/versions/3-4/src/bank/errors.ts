/** Банк ответил 429: слишком часто. Дело не сорвалось, просто не сейчас. */
export class TooOften extends Error {
  /** wait — через сколько миллисекунд банк просит прийти. */
  constructor(readonly wait: number) {
    super(`Банк просит подождать ${wait} мс`);
  }
}

/** Не выйдет никогда, сколько ни повторяй. */
export class Hopeless extends Error {}
