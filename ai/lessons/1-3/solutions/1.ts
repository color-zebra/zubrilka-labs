/** Цитата настоящая: дословно есть в том разделе, на который ссылается модель. */
export function quoteIsReal({ section, quote }: Draft, sections: string[]): boolean {
  const source = sections[section - 1];
  if (!source || flat(quote).length < 20) return false;
  return flat(source).includes(flat(quote));
}
