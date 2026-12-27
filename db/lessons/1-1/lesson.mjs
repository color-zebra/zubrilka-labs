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
      compare: [{ what: "Столбцы таблицы owners и их типы", table: "owners", columns: true, sql: columnsOf("owners") }],
      right: [
        `CREATE TABLE owners (id serial, name varchar(100), phone varchar(20), joined_on date);`,
      ],
      wrong: [
        `CREATE TABLE owners (id integer, name text, phone bigint, joined_on date);`,
        `CREATE TABLE owners (id integer, name text, phone text, joined_on timestamptz);`,
        `CREATE TABLE owners (id integer, name text, phone text, joined_on date, note text);`,
      ],
    },
    {
      kind: "state",
      text: `
        Создайте таблицу apartments — квартиры: id, owner_id (номер хозяина), city, title, address,
        rooms (число комнат), area (площадь, бывает 40.5), price_per_night (рубли, целым числом),
        pets_allowed (можно ли с животными), published_on (день публикации).`,
      compare: [{ what: "Столбцы таблицы apartments и их типы", table: "apartments", columns: true, sql: columnsOf("apartments") }],
      right: [
        `CREATE TABLE apartments (title text, id bigint, owner_id integer, city text, address varchar(200), rooms smallint, area numeric, price_per_night integer, pets_allowed bool, published_on date);`,
      ],
      wrong: [
        `CREATE TABLE apartments (title text, id bigint, owner_id integer, city text, address varchar(200), rooms smallint, area integer, price_per_night integer, pets_allowed bool, published_on date);`,
        `CREATE TABLE apartments (title text, id bigint, owner_id integer, city text, address varchar(200), rooms smallint, area real, price_per_night integer, pets_allowed bool, published_on date);`,
        `CREATE TABLE apartments (title text, id bigint, owner_id integer, city text, address varchar(200), rooms smallint, area numeric(5, 1), price_per_night double precision, pets_allowed bool, published_on date);`,
      ],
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
      wrong: [
        "SELECT title, price_per_night FROM apartments WHERE title ILIKE '%студия%' ORDER BY 2",
        `SELECT title, price_per_night FROM apartments WHERE title ILIKE '%тудия%' ORDER BY price_per_night`,
        `SELECT title, price_per_night FROM apartments WHERE title ILIKE 'студия%'`,
        `SELECT price_per_night, title FROM apartments WHERE title ILIKE 'студия%' ORDER BY price_per_night`,
      ],
      variants: [
        {
          what: "появится квартира «Большая студия»",
          sql: `INSERT INTO apartments
                  (id, owner_id, city, title, address, rooms, area, price_per_night, pets_allowed, published_on)
                VALUES (1000, 1, 'Казань', 'Большая студия', 'Садовая, 14', 1, 40, 1000, false, '2026-04-15')`,
        },
      ],
      right: [
        `SELECT title, price_per_night FROM apartments WHERE left(title, 6) = 'Студия' ORDER BY price_per_night, id`,
      ],
    },
    {
      kind: "query",
      text: `
        Квартиры в Казани или Калининграде не дороже 3900 за ночь: город, название, цена.`,
      wrong: [
        "SELECT city, title, price_per_night FROM apartments WHERE city IN ('Казань', 'Калининград') AND price_per_night < 3900",
        `SELECT city, title, price_per_night FROM apartments WHERE city = 'Казань' OR city = 'Калининград' AND price_per_night <= 3900`,
      ],
      right: [
        `SELECT city, title, price_per_night FROM apartments WHERE (city = 'Казань' OR city = 'Калининград') AND price_per_night < 3901 ORDER BY 3`,
      ],
    },
    {
      kind: "query",
      ordered: true,
      text: `
        Квартиры, опубликованные с 1 по 10 мая 2026 года включительно: название и день публикации,
        сначала новые.`,
      right: [
        `SELECT title, published_on FROM apartments WHERE published_on >= '2026-05-01' AND published_on < '2026-05-11' ORDER BY 2 DESC`,
      ],
      wrong: [
        `SELECT title, published_on FROM apartments WHERE published_on >= '2026-05-01' AND published_on < '2026-05-10' ORDER BY 2 DESC`,
      ],
    },
    {
      kind: "query",
      ordered: true,
      text: `
        Три квартиры с самой высокой ценой за квадратный метр: название, цена за ночь, площадь.
        На первом месте — самая дорогая за метр.`,
      right: [
        `SELECT title, price_per_night, area FROM apartments ORDER BY round(price_per_night / area, 2) DESC, id FETCH FIRST 3 ROWS ONLY`,
      ],
      wrong: [
        `SELECT title, price_per_night, area FROM apartments ORDER BY price_per_night DESC LIMIT 3`,
      ],
    },
  ],
};
