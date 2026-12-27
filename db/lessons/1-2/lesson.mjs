import { columnsOf } from "../probes.mjs";

export default {
  title: "Пустые значения и правки",
  after: "1-3",
  tasks: [
    {
      kind: "state",
      text: `
        Создайте таблицу guests — id, name, email, phone — и загрузите в неё файл 1-2/guests.csv.
        Правил и ключей пока не добавляйте.`,
      compare: [
        { what: "Столбцы таблицы guests и их типы", table: "guests", columns: true, sql: columnsOf("guests") },
        { what: "Гости", sql: "SELECT id, name, email FROM guests" },
      ],
      right: [
        `CREATE TABLE guests (id bigint, name varchar(100), email varchar(100), phone varchar(20));
\\copy guests FROM '1-2/guests.csv' WITH (FORMAT csv, HEADER true)`,
        `CREATE TABLE guests (id integer, name varchar(100), email varchar(100), phone varchar(20));
\\copy guests FROM '1-2/guests.csv' CSV HEADER FORCE NULL phone`,
      ],
      wrong: [
        `CREATE TABLE guests (id integer, name varchar(100), email varchar(100), phone varchar(20));
\\copy guests FROM '1-2/guests.csv' CSV HEADER
\\copy guests FROM '1-2/guests.csv' CSV HEADER`,
        `CREATE TABLE guests (id text, name varchar(100), email varchar(100), phone varchar(20));
\\copy guests FROM '1-2/guests.csv' CSV HEADER`,
      ],
    },
    {
      kind: "state",
      text: `
        У трёх гостей вместо телефона пустая строка. Замените её на NULL.`,
      compare: [{ what: "Телефоны гостей", sql: "SELECT id, phone FROM guests" }],
      right: [
        `UPDATE guests SET phone = NULLIF(phone, '')`,
      ],
      wrong: [
        `UPDATE guests SET phone = NULL`,
      ],
    },
    {
      kind: "query",
      text: `
        Опубликованные квартиры, куда нельзя обещать заезд с животным: хозяин отказал или ничего не ответил.
        Номер и название.`,
      right: [
        "SELECT id, title FROM apartments WHERE pets_allowed IS DISTINCT FROM true AND published_on IS NOT NULL",
        `SELECT id, title FROM apartments WHERE pets_allowed IS NOT TRUE AND published_on IS NOT NULL`,
      ],
      variants: [
        {
          what: "появится неопубликованная квартира без ответа про животных",
          sql: `INSERT INTO apartments (id, owner_id, city, title, address, rooms, area, price_per_night)
                VALUES (1000, 1, 'Казань', 'Новая квартира', 'Садовая, 14', 1, 40, 3000)`,
        },
      ],
      wrong: [
        "SELECT id, title FROM apartments WHERE published_on IS NOT NULL AND pets_allowed = false OR pets_allowed IS NULL",
        "SELECT id, title FROM apartments WHERE pets_allowed = false OR pets_allowed IS NULL AND published_on IS NOT NULL",
        "SELECT id, title FROM apartments WHERE pets_allowed IS NULL AND published_on IS NOT NULL",
        `SELECT id, title FROM apartments WHERE pets_allowed <> true AND published_on IS NOT NULL`,
        `SELECT id, title FROM apartments WHERE pets_allowed IS NOT TRUE`,
      ],
    },
    {
      kind: "query",
      needs: 2,
      text: `
        Как связаться с каждым гостем: имя и телефон, а если телефона нет — почта. Два столбца, все гости.`,
      right: [
        "SELECT name, CASE WHEN phone IS NULL THEN email ELSE phone\nEND AS contact FROM guests",
        `SELECT name, COALESCE(NULLIF(phone, ''), email) FROM guests`,
      ],
      wrong: [
        `SELECT name, COALESCE(email, phone) FROM guests`,
      ],
    },
    {
      kind: "state",
      text: `
        Анна Белова просит поднять цену «Студии у кремля» до 3200. Остальные цены не меняются.`,
      compare: [{ what: "Цены квартир", sql: "SELECT id, price_per_night FROM apartments WHERE id <= 10" }],
      // По ценам после команды не видно, как в ней нашли квартиру: выполняем её ещё раз, когда 3000 стоят две.
      replay: {
        given: "UPDATE apartments SET price_per_night = 3000 WHERE id = 1",
        probe: "SELECT id, price_per_night FROM apartments",
        variants: [{ what: "столько же стоит ещё одна квартира", sql: "UPDATE apartments SET price_per_night = 3000 WHERE id = 9" }],
      },
      right: [
        `UPDATE apartments SET price_per_night = price_per_night + 200 WHERE title = 'Студия у кремля'`,
      ],
      wrong: [
        `UPDATE apartments SET price_per_night = 3200`,
        `UPDATE apartments SET price_per_night = 3200 WHERE price_per_night = 3000`,
      ],
    },
  ],
};
