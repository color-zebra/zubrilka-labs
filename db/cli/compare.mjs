// Сравнение двух результатов запроса и человеческое объяснение разницы.

const NUMERIC = new Set([20, 21, 23, 700, 701, 1700]);

/** 4.10 и 4.1, 2026-08-01 и 2026-08-01 00:00:00 — одно и то же значение. */
function normalize(value, type) {
  if (value === null) return null;
  if (NUMERIC.has(type)) {
    const [whole, fraction = ""] = value.split(".");
    const rest = fraction.replace(/0+$/, "");
    return rest ? `${whole}.${rest}` : whole;
  }
  return value.replace(/^(\d{4}-\d\d-\d\d) 00:00:00(\+00)?$/, "$1");
}

const toKeys = (result) =>
  result.rows.map((row) => JSON.stringify(row.map((value, i) => normalize(value, result.fields[i].dataTypeID))));

export function plural(n, one, few, many) {
  const tail = Math.abs(n) % 100;
  const last = tail % 10;
  if (tail > 10 && tail < 20) return `${n} ${many}`;
  if (last === 1) return `${n} ${one}`;
  return last > 1 && last < 5 ? `${n} ${few}` : `${n} ${many}`;
}
const rowsText = (n) => plural(n, "строка", "строки", "строк");
const columnsText = (n) => plural(n, "столбец", "столбца", "столбцов");

/** Чего в первом списке больше, чем во втором, — с учётом повторов. */
function subtract(from, other) {
  const left = new Map();
  for (const key of other) left.set(key, (left.get(key) ?? 0) + 1);
  return from.filter((key) => {
    const count = left.get(key) ?? 0;
    if (count) left.set(key, count - 1);
    return !count;
  });
}

function show(title, keys) {
  const lines = keys.slice(0, 3).map((key) => `    ${JSON.parse(key).map((v) => v ?? "NULL").join(" | ")}`);
  if (keys.length > 3) lines.push(`    …и ещё ${rowsText(keys.length - 3)}`);
  return [`  ${title}:`, ...lines];
}

/** Где ответ разошёлся с верным, но без верных значений: в задании с одной строкой они и есть ответ. Строки сводим по первым
 *  столбцам: по скольким нужно, чтобы строки не повторялись. */
function showMine(mine, expected, missing, extra) {
  const all = [toKeys(mine), toKeys(expected)].map((keys) => keys.map((key) => JSON.parse(key)));
  const nameOf = (row, size) => row.slice(0, size).map((value) => value ?? "NULL").join(", ");
  const size = expected.fields.findIndex((_, i) => all.every((rows) => new Set(rows.map((row) => nameOf(row, i + 1))).size === rows.length)) + 1 || expected.fields.length;
  const right = new Map(missing.map((key) => JSON.parse(key)).map((row) => [nameOf(row, size), row]));
  const alone = expected.rows.length === 1 && mine.rows.length === 1;
  const lines = [];
  const strange = [];
  for (const key of extra) {
    const row = JSON.parse(key);
    const pair = alone ? JSON.parse(missing[0]) : right.get(nameOf(row, size));
    if (!pair) {
      strange.push(key);
      continue;
    }
    right.delete(nameOf(row, size));
    const wrong = row.flatMap((value, i) => (value === pair[i] ? [] : [`столбец ${i + 1} — у вас ${value ?? "NULL"}`]));
    lines.push(`  Не сошлось${alone ? "" : ` в строке «${nameOf(row, size)}»`}: ${wrong.join(", ")}.`);
  }
  if (lines.length > 3) lines.splice(3, Infinity, `  …и ещё ${rowsText(lines.length - 3)}.`);
  if (strange.length) lines.push(...show("Таких строк быть не должно", strange));
  if (right.size && !alone) lines.push(`  Не хватает: ${rowsText(right.size)}.`);
  return lines;
}

/** Те же значения в тех же строках, только столбцы переставлены. */
const sameButShuffled = (mine, expected) => {
  const cells = (result) =>
    result.rows.map((row) => JSON.stringify(row.map((value, i) => String(normalize(value, result.fields[i].dataTypeID))).sort()));
  const [left, right] = [cells(mine), cells(expected)];
  return left.length > 0 && left.length === right.length && subtract(left, right).length === 0;
};

/** Задание просит порядок, а ORDER BY в запросе нет: строки легли как надо случайно. */
export const forgotOrder = ({ ordered }, answer) =>
  ordered && !/\border\s+by\b/i.test(answer.replace(/\/\*[\s\S]*?\*\/|--.*$/gm, ""))
    ? ["  Строки верные и стоят по порядку, но случайно: порядок обещает только ORDER BY, а его в запросе нет."]
    : null;

/**
 * null — результаты совпали, иначе строки с объяснением. Имена столбцов не важны, их порядок важен.
 * columns — сравниваем устройство таблицы: каждая строка ответа описывает столбец.
 * secret — не показывать верные значения, только где разошлось.
 */
export function explainDifference(mine, expected, { ordered = false, columns = false, secret = false } = {}) {
  if (!mine) return ["  Запрос ничего не вернул: в файле нужен SELECT."];
  if (mine.fields.length !== expected.fields.length) {
    return [
      `  У вас ${plural(mine.fields.length, "столбец", "столбца", "столбцов")}, ожидалось ${expected.fields.length}: ` +
        `${expected.fields.map((field) => field.name).join(", ")}.`,
    ];
  }
  const mineKeys = toKeys(mine);
  const expectedKeys = toKeys(expected);
  const missing = subtract(expectedKeys, mineKeys);
  const extra = subtract(mineKeys, expectedKeys);
  if (!missing.length && !extra.length) {
    if (ordered && mineKeys.some((key, i) => key !== expectedKeys[i])) {
      return ["  Строки верные, но стоят в другом порядке: посмотрите на ORDER BY."];
    }
    return null;
  }
  if (!columns && mine.fields.length > 1 && sameButShuffled(mine, expected)) {
    return [`  Значения верные, но столбцы стоят в другом порядке. Нужно так: ${expected.fields.map((field) => field.name).join(", ")}.`];
  }
  const same = columns ? "Число столбцов верное" : "Число строк верное";
  return [
    mineKeys.length === expectedKeys.length
      ? `  ${same} (${mineKeys.length}), но ${columns ? "сами столбцы отличаются" : "содержимое отличается"}.`
      : `  У вас ${(columns ? columnsText : rowsText)(mineKeys.length)}, ожидалось ${expectedKeys.length}.`,
    ...(secret ? showMine(mine, expected, missing, extra) : [...(missing.length ? show("Не хватает", missing) : []), ...(extra.length ? show("Лишнее", extra) : [])]),
  ];
}
