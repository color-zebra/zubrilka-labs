// Общее для заданий: пробы state — что за столбцы в таблице и свободен ли следующий номер — и чужие ответы для самопроверки.

/** Чужой ответ — эталон, в котором что-то заменено: swap([было, стало], …). Видно саму ошибку, и от эталона он не отстанет. */
export const swap = (...pairs) => (solution) =>
  pairs.reduce((code, [from, to]) => {
    if (!code.includes(from)) throw new Error(`В эталоне нет «${from}»: поправьте вариант в lesson.mjs.`);
    return code.replace(from, () => to);
  }, solution);

/** Столбцы и вид типа: integer и bigint, text и varchar для проверки — одно и то же. */
export const columnsOf = (table, only) => `
  SELECT column_name, CASE
    WHEN data_type IN ('smallint', 'integer', 'bigint') THEN 'целое число'
    WHEN data_type IN ('text', 'character varying') THEN 'текст'
    WHEN data_type = 'numeric' THEN 'точное дробное число'
    WHEN data_type = 'boolean' THEN 'да или нет'
    WHEN data_type = 'date' THEN 'дата'
    WHEN data_type LIKE 'timestamp%' THEN 'момент времени: ' || data_type
    WHEN data_type = 'USER-DEFINED' THEN 'свой тип ' || udt_name
    ELSE data_type END AS type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = '${table}'
  ${only ? `AND column_name IN (${only.map((name) => `'${name}'`).join(", ")})` : ""}`;

/** База сама выдаёт номер, и он ещё не занят. Последовательность не трогаем: проверка не должна тратить номера. */
export const nextNumberOf = (table) => `
  SELECT CASE
    WHEN q.name IS NULL THEN 'база не выдаёт номер сама'
    WHEN s.last_value + s.is_called::integer > (SELECT COALESCE(max(id), 0) FROM ${table}) THEN 'номер свободен'
    ELSE 'следующий номер уже занят' END AS next_number
  FROM (SELECT pg_get_serial_sequence('${table}', 'id') AS name) AS q
  LEFT JOIN LATERAL pg_get_sequence_data(q.name::regclass) AS s ON true`;
