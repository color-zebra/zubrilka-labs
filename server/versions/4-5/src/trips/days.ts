/** Следующий день: nextDay('2032-07-31') — это '2032-08-01'. Дни в таком виде сравнивают как строки. */
export function nextDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}
