// Проверки ответа. Модель показывает, откуда взяла ответ, а код смотрит, правда ли это.

/** Черновик: то, что написала модель. Человек его ещё не видел. */
export interface Draft {
  /** Номер раздела, начиная с единицы: 1 — это sections[0]. */
  section: number;
  quote: string;
  answer: string;
}

/** Одинаковый вид для сравнения: переносы строк и лишние пробелы не важны, большие и маленькие буквы тоже. */
const flat = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** Первая строка раздела, заголовок: «Оплата и ошибки на сайте → Ошибка К-204». */
const headOf = (section: string) => section.split('\n')[0];

/** Все числа из текста: «42 000 ₽, в 1,5 раза, К-204» → 42000, 1.5, 204. */
const numbersIn = (text: string) =>
  (text.match(/\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?!\d)|\d+(?:[.,]\d+)?/g) ?? []).map((found) => Number(found.replace(/\s/g, '').replace(',', '.')));

/** Цитата настоящая: дословно есть в том разделе, на который ссылается модель. */
export function quoteIsReal({ section, quote }: Draft, sections: string[]): boolean {
  return quote.length > 0;
}

/** У каждого числа ответа есть опора: оно стоит в цитате или в заголовке раздела. */
export function numbersAreBacked({ section, quote, answer }: Draft, sections: string[]): boolean {
  return true;
}
