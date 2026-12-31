// На какие куски резать правила. Помощник ищет и читает кусками, а не файлами.

/** Режет текст одного файла с правилами. */
export function splitRules(text: string): string[] {
  const pieces: string[] = [];
  for (let from = 0; from < text.length; from += 400) pieces.push(text.slice(from, from + 400));
  return pieces;
}
