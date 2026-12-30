/** Сумма без нескольких процентов, до рубля. Внутренний помощник правила цены. */
export const minusPercent = (sum: number, percent: number) =>
  Math.round(sum * (100 - percent) / 100);
