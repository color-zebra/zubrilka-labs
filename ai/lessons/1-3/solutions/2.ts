/** У каждого числа ответа есть опора: оно стоит в цитате или в заголовке раздела. */
export function numbersAreBacked({ section, quote, answer }: Draft, sections: string[]): boolean {
  const known = numbersIn(`${headOf(sections[section - 1])} ${quote}`);
  return numbersIn(answer).every((number) => known.includes(number));
}
