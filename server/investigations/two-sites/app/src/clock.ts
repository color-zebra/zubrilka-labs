/** Часы «Ключа»: стенд живёт в 2026 году, а история — в ноябре 2031-го. Сдвиг один на весь прогон, время идёт как обычно. */
const SHIFT = Number(process.env.CLOCK_SHIFT ?? 0);
export const now = () => new Date(Date.now() + SHIFT);

const ZONES: Record<string, string> = { Калининград: 'Europe/Kaliningrad' };

/** Который сейчас день и час в городе квартиры. */
export function nowIn(city: string) {
  const text = now().toLocaleString('sv-SE', { timeZone: ZONES[city] ?? 'Europe/Moscow' });
  return { on: text.slice(0, 10), hour: Number(text.slice(11, 13)) };
}

/** Сколько дней от одной даты до другой. */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
