import { columnsOf } from "../probes.mjs";

const season = (values) => {
  const row = { apartment_id: 6, starts_on: "'2026-06-01'", ends_on: "'2026-08-31'", price_per_night: 8000, ...values };
  return `INSERT INTO season_prices (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).join(", ")})`;
};
const NOT_NULL = "23502";
const ALREADY_TAKEN = "23505";
const CHECK = "23514";

export default {
  title: "Приводим в порядок",
  after: "1-6-done",
  tasks: [
    {
      kind: "state",
      text: `
        В таблице agency_sheet исправьте телефон Павла Рудина: верный — +7 900 000-03-01.
        Затем перенесите из неё города, хозяев и гостей в cities, owners и guests, не создав дублей.
        День прихода хозяев — 10 сентября 2026 года. Телефонов гостей в таблице агентства нет.`,
      compare: [
        { what: "Телефоны хозяев в agency_sheet", sql: "SELECT owner_name, owner_phone FROM agency_sheet" },
        { what: "Города", sql: "SELECT name, timezone FROM cities" },
        { what: "Хозяева", sql: "SELECT name, phone, joined_on FROM owners" },
        { what: "Гости", sql: "SELECT name, email, phone FROM guests" },
      ],
      wrong: [
        `INSERT INTO cities (name, timezone) SELECT DISTINCT city, timezone FROM agency_sheet ON CONFLICT (name) DO NOTHING;
         INSERT INTO owners (name, phone, joined_on) SELECT DISTINCT owner_name, owner_phone, '2026-09-10'::date FROM agency_sheet;
         INSERT INTO guests (name, email) SELECT DISTINCT guest_name, guest_email FROM agency_sheet ON CONFLICT (email) DO NOTHING`,
      ],
    },
    {
      kind: "state",
      needs: 1,
      text: `
        Перенесите квартиры агентства в apartments. Цена за ночь — из таблицы агентства.
        Ответа про животных нет, и квартиры пока не опубликованы.`,
      compare: [
        {
          what: "Квартиры вместе с хозяином и городом",
          sql: `SELECT a.title, a.address, c.name AS city, o.name AS owner, a.rooms, a.area, a.price_per_night,
                       a.pets_allowed, a.published_on
                FROM apartments AS a
                JOIN owners AS o ON o.id = a.owner_id
                JOIN cities AS c ON c.id = a.city_id`,
        },
      ],
      right: [
        `INSERT INTO apartments (owner_id, city_id, title, address, rooms, area, price_per_night)
         SELECT DISTINCT o.id, c.id, s.apartment, s.address, s.rooms, s.area, s.price_per_night
         FROM agency_sheet AS s JOIN owners AS o ON o.name = s.owner_name JOIN cities AS c ON c.name = s.city`,
      ],
      wrong: [
        `INSERT INTO apartments (owner_id, city_id, title, address, rooms, area, price_per_night, published_on)
         SELECT DISTINCT o.id, c.id, s.apartment, s.address, s.rooms, s.area, s.price_per_night, '2026-09-10'::date
         FROM agency_sheet AS s JOIN owners AS o ON o.name = s.owner_name JOIN cities AS c ON c.name = s.city`,
      ],
    },
    {
      kind: "state",
      needs: 2,
      text: `
        Перенесите брони агентства в bookings. Все они подтверждены.`,
      compare: [
        {
          what: "Брони вместе с квартирой и гостем",
          sql: `SELECT a.address, g.email, b.check_in, b.check_out, b.price_per_night, b.status
                FROM bookings AS b
                JOIN apartments AS a ON a.id = b.apartment_id
                JOIN guests AS g ON g.id = b.guest_id`,
        },
      ],
      right: [
        `INSERT INTO bookings (apartment_id, guest_id, check_in, check_out, price_per_night, status)
         SELECT a.id, g.id, s.check_in, s.check_out, s.price_per_night, 'confirmed'
         FROM agency_sheet AS s JOIN apartments AS a ON a.title = s.apartment JOIN guests AS g ON g.email = s.guest_email`,
      ],
    },
    {
      kind: "state",
      text: `
        Спроектируйте таблицу season_prices: apartment_id, starts_on, ends_on (последний день сезона, входит в него),
        price_per_night. Все требования — в уроке. Запишите в неё сезоны:
        квартира 4 — с 1 июня по 31 августа 2026 года, 15000;
        квартира 4 — с 28 декабря 2026 года по 8 января 2027 года, 18000;
        квартира 5 — с 1 июля по 31 августа 2026 года, 6900.`,
      compare: [
        {
          what: "Столбцы таблицы season_prices и их типы",
          table: "season_prices",
          columns: true,
          sql: columnsOf("season_prices", ["apartment_id", "starts_on", "ends_on", "price_per_night"]),
        },
        { what: "Сезоны", sql: "SELECT apartment_id, starts_on, ends_on, price_per_night FROM season_prices" },
      ],
      rules: [
        { what: "сезон новой квартиры", sql: season({}) },
        { what: "сезон в один день", sql: season({ ends_on: "'2026-06-01'" }) },
        { what: "сезон другой квартиры с того же дня", sql: season({ starts_on: "'2026-07-01'" }) },
        { what: "два сезона одной квартиры с одного дня", error: ALREADY_TAKEN, sql: season({ apartment_id: 4 }) },
        { what: "сезон квартиры 99, которой нет", error: "23503", sql: season({ apartment_id: 99 }) },
        { what: "сезон кончается раньше, чем начался", error: CHECK, sql: season({ ends_on: "'2026-05-31'" }) },
        { what: "сезон с нулевой ценой", error: CHECK, sql: season({ price_per_night: 0 }) },
        { what: "сезон без квартиры", error: NOT_NULL, sql: season({ apartment_id: "NULL" }) },
        { what: "сезон без первого дня", error: NOT_NULL, sql: season({ starts_on: "NULL" }) },
        { what: "сезон без последнего дня", error: NOT_NULL, sql: season({ ends_on: "NULL" }) },
        { what: "сезон без цены", error: NOT_NULL, sql: season({ price_per_night: "NULL" }) },
      ],
      right: [
        `CREATE TABLE season_prices (id serial PRIMARY KEY, apartment_id integer NOT NULL REFERENCES apartments (id), starts_on date NOT NULL, ends_on date NOT NULL,
           price_per_night integer NOT NULL CHECK (price_per_night > 0), UNIQUE (apartment_id, starts_on), CHECK (ends_on >= starts_on));
         INSERT INTO season_prices (apartment_id, starts_on, ends_on, price_per_night) VALUES
           (4, '2026-06-01', '2026-08-31', 15000), (4, '2026-12-28', '2027-01-08', 18000), (5, '2026-07-01', '2026-08-31', 6900)`,
      ],
      wrong: [
        `CREATE TABLE season_prices (apartment_id integer NOT NULL REFERENCES apartments (id), starts_on date NOT NULL, ends_on date NOT NULL,
           price_per_night integer NOT NULL CHECK (price_per_night > 0), UNIQUE (apartment_id, starts_on), CHECK (ends_on > starts_on));
         INSERT INTO season_prices (apartment_id, starts_on, ends_on, price_per_night) VALUES
           (4, '2026-06-01', '2026-08-31', 15000), (4, '2026-12-28', '2027-01-08', 18000), (5, '2026-07-01', '2026-08-31', 6900)`,
        `CREATE TABLE season_prices (apartment_id integer NOT NULL REFERENCES apartments (id), starts_on date NOT NULL, ends_on date NOT NULL,
           price_per_night integer NOT NULL CHECK (price_per_night > 0), CHECK (ends_on >= starts_on));
         INSERT INTO season_prices (apartment_id, starts_on, ends_on, price_per_night) VALUES
           (4, '2026-06-01', '2026-08-31', 15000), (4, '2026-12-28', '2027-01-08', 18000), (5, '2026-07-01', '2026-08-31', 6900)`,
        `CREATE TABLE season_prices (apartment_id integer NOT NULL REFERENCES apartments (id), starts_on date NOT NULL, ends_on date NOT NULL,
           price_per_night integer NOT NULL CHECK (price_per_night > 0), UNIQUE (starts_on), CHECK (ends_on >= starts_on));
         INSERT INTO season_prices (apartment_id, starts_on, ends_on, price_per_night) VALUES
           (4, '2026-06-01', '2026-08-31', 15000), (4, '2026-12-28', '2027-01-08', 18000), (5, '2026-07-01', '2026-08-31', 6900)`,
      ],
    },
    {
      kind: "query",
      needs: 4,
      text: `
        Сколько стоит ночь с 31 августа на 1 сентября 2026 года в каждой квартире Сочи: название и цена.
        Есть сезон на 31 августа — цена сезона, нет — обычная.`,
      right: [
        `SELECT a.title, COALESCE((SELECT s.price_per_night FROM season_prices AS s
           WHERE s.apartment_id = a.id AND s.starts_on <= '2026-08-31' AND s.ends_on >= '2026-08-31'), a.price_per_night)
         FROM apartments AS a JOIN cities AS c ON c.id = a.city_id WHERE c.name = 'Сочи'`,
      ],
      wrong: [
        `SELECT a.title, COALESCE((SELECT s.price_per_night FROM season_prices AS s
           WHERE s.apartment_id = a.id AND s.starts_on <= '2026-08-31' AND s.ends_on > '2026-08-31'), a.price_per_night)
         FROM apartments AS a JOIN cities AS c ON c.id = a.city_id WHERE c.name = 'Сочи'`,
        `SELECT a.title, COALESCE((SELECT s.price_per_night FROM season_prices AS s
           WHERE s.apartment_id = a.id AND s.starts_on <= '2026-08-31' AND s.ends_on >= '2026-08-31'), a.price_per_night)
         FROM apartments AS a JOIN cities AS c ON c.id = a.city_id WHERE c.name = 'Сочи' AND a.published_on IS NOT NULL`,
      ],
    },
    {
      kind: "state",
      text: `
        Добавьте в apartments столбцы rating_avg (средняя оценка, до сотых; без отзывов — NULL)
        и reviews_count (число отзывов, обязательный; без отзывов — 0) и посчитайте их для всех квартир.`,
      compare: [
        { what: "Новые столбцы и их типы", columns: true, sql: columnsOf("apartments", ["rating_avg", "reviews_count"]) },
        { what: "Оценки квартир", sql: "SELECT title, rating_avg, reviews_count FROM apartments WHERE id <= 10" },
      ],
      rules: [
        { what: "число отзывов NULL", error: NOT_NULL, sql: "UPDATE apartments SET reviews_count = NULL WHERE id = 1" },
      ],
      right: [
        `ALTER TABLE apartments ADD COLUMN rating_avg numeric, ADD COLUMN reviews_count integer NOT NULL DEFAULT 0;
         UPDATE apartments AS a SET
           reviews_count = (SELECT count(r.id) FROM bookings AS b LEFT JOIN reviews AS r ON r.booking_id = b.id WHERE b.apartment_id = a.id),
           rating_avg = (SELECT round(avg(r.rating), 2) FROM bookings AS b JOIN reviews AS r ON r.booking_id = b.id WHERE b.apartment_id = a.id)`,
      ],
      wrong: [
        `ALTER TABLE apartments ADD COLUMN rating_avg numeric(2, 1), ADD COLUMN reviews_count integer NOT NULL DEFAULT 0;
         UPDATE apartments AS a SET
           reviews_count = (SELECT count(r.id) FROM bookings AS b LEFT JOIN reviews AS r ON r.booking_id = b.id WHERE b.apartment_id = a.id),
           rating_avg = (SELECT round(avg(r.rating), 2) FROM bookings AS b JOIN reviews AS r ON r.booking_id = b.id WHERE b.apartment_id = a.id)`,
        `ALTER TABLE apartments ADD COLUMN rating_avg numeric(3, 2), ADD COLUMN reviews_count integer;
         UPDATE apartments AS a SET
           reviews_count = (SELECT count(r.id) FROM bookings AS b LEFT JOIN reviews AS r ON r.booking_id = b.id WHERE b.apartment_id = a.id),
           rating_avg = (SELECT round(avg(r.rating), 2) FROM bookings AS b JOIN reviews AS r ON r.booking_id = b.id WHERE b.apartment_id = a.id)`,
        `ALTER TABLE apartments ADD COLUMN rating_avg numeric(3, 2), ADD COLUMN reviews_count integer NOT NULL DEFAULT 0;
         UPDATE apartments AS a SET
           reviews_count = (SELECT count(*) FROM bookings AS b LEFT JOIN reviews AS r ON r.booking_id = b.id WHERE b.apartment_id = a.id),
           rating_avg = (SELECT round(avg(r.rating), 2) FROM bookings AS b JOIN reviews AS r ON r.booking_id = b.id WHERE b.apartment_id = a.id)`,
      ],
    },
  ],
};
