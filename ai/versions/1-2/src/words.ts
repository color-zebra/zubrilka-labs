// Поиск по словам и его слияние с поиском по смыслу. Помощник этим не пользуется: это опыт из урока 1-2, lab search слова.

const wordsOf = (text: string) =>
  (text.toLowerCase().replaceAll('ё', 'е').match(/[\p{L}\d]+(?:-\d+)?/gu) ?? []).map((word) => (/\d/.test(word) ? word : word.slice(0, 5)));

/** BM25: сколько слов вопроса есть в тексте. Редкое слово весит больше, а длинный текст не получает преимущества. */
function scores(question: string, texts: string[]): number[] {
  const documents = texts.map(wordsOf);
  const average = documents.reduce((sum, words) => sum + words.length, 0) / documents.length;
  const asked = [...new Set(wordsOf(question))].map((word) => {
    const having = documents.filter((words) => words.includes(word)).length;
    return { word, weight: Math.log(1 + (documents.length - having + 0.5) / (having + 0.5)) };
  });
  return documents.map((words) =>
    asked.reduce((sum, { word, weight }) => {
      const times = words.filter((other) => other === word).length;
      return sum + (weight * times * 2.2) / (times + 1.2 * (0.25 + (0.75 * words.length) / average));
    }, 0),
  );
}

/** Слияние двух списков по местам (RRF): кусок, который высоко в обоих, поднимается наверх. */
export function mixWithWords<T extends { text: string }>(question: string, byMeaning: T[]): T[] {
  const words = scores(question, byMeaning.map(({ text }) => text));
  const byWords = byMeaning.filter((_, i) => words[i] > 0).sort((a, b) => words[byMeaning.indexOf(b)] - words[byMeaning.indexOf(a)]);
  const total = (piece: T) => {
    const place = byWords.indexOf(piece);
    return 1 / (61 + byMeaning.indexOf(piece)) + (place < 0 ? 0 : 1 / (61 + place));
  };
  return [...byMeaning].sort((a, b) => total(b) - total(a));
}
