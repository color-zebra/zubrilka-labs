/** Деньги в коде и в базе — целые копейки. Рубли бывают только на экране и в чужих сообщениях. */

/** «12600.00» из чужого сообщения — в копейки. */
export function toKopecks(text: string): number {
  const match = /^(\d+)\.(\d{2})$/.exec(text);
  if (!match) throw new Error(`Не похоже на сумму: ${text}`);
  return Number(match[1]) * 100 + Number(match[2]);
}

/** Копейки — в «12600.00», как просит платёжный сервис. */
export const toText = (kopecks: number) =>
  `${Math.floor(kopecks / 100)}.${String(kopecks % 100).padStart(2, '0')}`;

const rub = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' });
/** Для человека: «12 600,00 ₽». */
export const rubles = (kopecks: number) => rub.format(kopecks / 100);
