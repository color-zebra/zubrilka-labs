/** Занятые дни из файла календаря. Не календарь — null. */
export function readDays(text: string): string[] | null {
  if (!text.startsWith('BEGIN:VCALENDAR')) return null;
  return [...text.matchAll(/^DTSTART;VALUE=DATE:(\d{4})(\d\d)(\d\d)/gm)]
    .map(([, year, month, day]) => `${year}-${month}-${day}`);
}
