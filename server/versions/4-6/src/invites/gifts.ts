/** Сколько рублей дарим каждому. */
const GIFT = 1000;
/** Сколько процентов цены «Ключ» оставляет себе. Остальное получает хозяин. */
export const COMMISSION = 10;

/** Подарки за поездку с такой ценой: скидка другу и бонус тому, кто его позвал. */
export function giftsFor(price: number) {
  return { friend: GIFT, inviter: GIFT };
}
