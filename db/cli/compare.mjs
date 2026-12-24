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

/** null — результаты совпали, иначе строки с объяснением. Имена столбцов не важны, их порядок важен. */
export function explainDifference(mine, expected, { ordered = false } = {}) {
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
  return [
    mineKeys.length === expectedKeys.length
      ? `  Число строк верное (${mineKeys.length}), но содержимое отличается.`
      : `  У вас ${rowsText(mineKeys.length)}, ожидалось ${expectedKeys.length}.`,
    ...(missing.length ? show("Не хватает", missing) : []),
    ...(extra.length ? show("Лишнее", extra) : []),
  ];
}
