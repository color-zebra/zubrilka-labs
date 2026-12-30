/** Часы «Ключа»: стенд живёт в 2026 году, а история — в 2032-м. Сдвиг один на весь прогон, время идёт как обычно. */
const SHIFT = Number(process.env.CLOCK_SHIFT ?? 0);
export const now = () => new Date(Date.now() + SHIFT);

/** Московское время, как в журналах: 2032-04-29T12:16:08.114+03:00. */
export const stamp = () => new Date(now().getTime() + 3 * 3_600_000).toISOString().replace('Z', '+03:00');
