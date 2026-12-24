import { columnsOf } from "../probes.mjs";

export default {
  title: "Первые таблицы",
  after: "1-2",
  tasks: [
    {
      kind: "state",
      text: `
        Создайте таблицу owners — хозяева квартир: id, name, phone, joined_on.
        joined_on — день, когда хозяин пришёл в «Ключ».`,
      compare: [{ what: "Столбцы таблицы owners и их типы", table: "owners", sql: columnsOf("owners") }],
    },
    {
      kind: "state",
      text: `
        Создайте таблицу apartments — квартиры: id, owner_id (номер хозяина), city, title, address,
        rooms (число комнат), area (площадь, бывает 40.5), price_per_night (рубли без копеек),
        pets_allowed (можно ли с животными), published_on (день публикации).`,
      compare: [{ what: "Столбцы таблицы apartments и их типы", table: "apartments", sql: columnsOf("apartments") }],
    },
    {
      kind: "state",
      text: `
        Добавьте руками двух хозяев и одну квартиру (данные — в уроке),
        а остальные строки загрузите готовым файлом: \\i 1-1/rows.sql`,
      compare: [
        { what: "Строки таблицы owners", sql: "SELECT id, name, phone, joined_on FROM owners" },
        {
          what: "Строки таблицы apartments",
          sql: `SELECT id, owner_id, city, title, address, rooms, area, price_per_night, pets_allowed, published_on
                FROM apartments`,
        },
      ],
    },
    {
      kind: "query",
      ordered: true,
      text: `
        Все студии: название и цена за ночь, сначала дешёвые.
        Студия — квартира, название которой начинается с этого слова.`,
      wrong: ["SELECT title, price_per_night FROM apartments WHERE title ILIKE '%студия%' ORDER BY 2"],
      variants: [
        {
          what: "появится квартира «Большая студия»",
          sql: `INSERT INTO apartments
                  (id, owner_id, city, title, address, rooms, area, price_per_night, pets_allowed, published_on)
                VALUES (1000, 1, 'Казань', 'Большая студия', 'Садовая, 14', 1, 40, 1000, false, '2026-04-15')`,
        },
      ],
    },
    {
      kind: "query",
      text: `
        Квартиры в Казани или Калининграде не дороже 3900 за ночь: город, название, цена.`,
      wrong: [
        "SELECT city, title, price_per_night FROM apartments WHERE city IN ('Казань', 'Калининград') AND price_per_night < 3900",
      ],
    },
    {
      kind: "query",
      ordered: true,
      text: `
        Квартиры, опубликованные с 1 по 10 мая 2026 года включительно: название и день публикации,
        сначала новые.`,
    },
    {
      kind: "query",
      ordered: true,
      text: `
        Три квартиры с самой высокой ценой за квадратный метр: название, цена за ночь, площадь.
        На первом месте — самая дорогая за метр.`,
    },
  ],
};
