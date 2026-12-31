/** Чужой ответ для самопроверки — эталон, в котором что-то заменено: swap([было, стало], …). Видно саму ошибку, и от эталона он не отстанет. */
export const swap = (...pairs) => (solution) =>
  pairs.reduce((code, [from, to]) => {
    if (!code.includes(from)) throw new Error(`В эталоне нет «${from}»: поправьте вариант в lesson.mjs.`);
    return code.replace(from, () => to);
  }, solution);
