import { columnsOf, nextNumberOf } from "../probes.mjs";

const NOT_NULL = "23502";
const NO_SUCH_ROW = "23503";
const DUPLICATE = "23505";
const CHECK = "23514";
/** ON DELETE RESTRICT отвечает своим кодом, NO ACTION — тем же, что и вставка. */
const STILL_USED = ["23503", "23001"];

const setApartment = (change) => `UPDATE apartments SET ${change} WHERE id = 1`;
const booking = (values) => {
  const row = { id: 1000, apartment_id: 9, guest_id: 8, check_in: "'2026-10-10'", check_out: "'2026-10-12'", price_per_night: 5200, ...values };
  return `INSERT INTO bookings (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).join(", ")})`;
};

export default {
  title: "Ключи, правила и связи",
  after: "1-4",
  tasks: [
    {
      kind: "state",
      text: `
        Найдите и удалите две лишние строки: гостя, который записан второй раз (оставьте меньший номер),
        и квартиру, хозяина которой нет в таблице owners.`,
      compare: [
        { what: "Номера гостей", sql: "SELECT id FROM guests" },
        { what: "Номера квартир", sql: "SELECT id FROM apartments" },
      ],
    },
    {
      kind: "state",
      text: `
        Добавьте правила в owners и guests. В обеих таблицах id — первичный ключ, следующий номер выдаёт база.
        Обязательны: у хозяина name и joined_on, у гостя name и email. Почта гостя не повторяется.
        Телефон может быть неизвестен.`,
      compare: [
        { what: "Следующий номер в owners", sql: nextNumberOf("owners") },
        { what: "Следующий номер в guests", sql: nextNumberOf("guests") },
      ],
      rules: [
        { what: "второй хозяин с номером 1", error: DUPLICATE, sql: "UPDATE owners SET id = 1 WHERE id = 5" },
        { what: "хозяин без имени", error: NOT_NULL, sql: "UPDATE owners SET name = NULL WHERE id = 5" },
        { what: "хозяин без дня прихода", error: NOT_NULL, sql: "UPDATE owners SET joined_on = NULL WHERE id = 5" },
        { what: "хозяин без телефона", sql: "UPDATE owners SET phone = NULL WHERE id = 5" },
        { what: "второй гость с номером 1", error: DUPLICATE, sql: "UPDATE guests SET id = 1 WHERE id = 8" },
        { what: "гость без имени", error: NOT_NULL, sql: "UPDATE guests SET name = NULL WHERE id = 8" },
        { what: "гость без почты", error: NOT_NULL, sql: "UPDATE guests SET email = NULL WHERE id = 8" },
        { what: "два гостя с одной почтой", error: DUPLICATE, sql: "UPDATE guests SET email = 'igor@example.com' WHERE id = 8" },
        { what: "два гостя с одним именем", sql: "UPDATE guests SET name = 'Игорь Лапин' WHERE id = 8" },
        { what: "гость без телефона", sql: "UPDATE guests SET phone = NULL WHERE id = 8" },
      ],
    },
    {
      kind: "state",
      text: `
        Добавьте правила в apartments. id — первичный ключ, следующий номер выдаёт база.
        owner_id обязателен и указывает на строку в owners.
        title, address, rooms, area и price_per_night обязательны; комнаты, площадь и цена больше нуля.
        Ответ про животных и день публикации могут быть неизвестны.`,
      compare: [{ what: "Следующий номер в apartments", sql: nextNumberOf("apartments") }],
      rules: [
        { what: "вторая квартира с номером 2", error: DUPLICATE, sql: setApartment("id = 2") },
        { what: "квартира без хозяина", error: NOT_NULL, sql: setApartment("owner_id = NULL") },
        { what: "квартира с хозяином 99, которого нет", error: NO_SUCH_ROW, sql: setApartment("owner_id = 99") },
        { what: "квартира без названия", error: NOT_NULL, sql: setApartment("title = NULL") },
        { what: "квартира без адреса", error: NOT_NULL, sql: setApartment("address = NULL") },
        { what: "квартира без числа комнат", error: NOT_NULL, sql: setApartment("rooms = NULL") },
        { what: "квартира без площади", error: NOT_NULL, sql: setApartment("area = NULL") },
        { what: "квартира без цены", error: NOT_NULL, sql: setApartment("price_per_night = NULL") },
        { what: "квартира, где ноль комнат", error: CHECK, sql: setApartment("rooms = 0") },
        { what: "квартира с нулевой площадью", error: CHECK, sql: setApartment("area = 0") },
        { what: "квартира с нулевой ценой", error: CHECK, sql: setApartment("price_per_night = 0") },
        { what: "квартира без ответа про животных и без публикации", sql: setApartment("pets_allowed = NULL, published_on = NULL") },
      ],
    },
    {
      kind: "state",
      text: `
        Вынесите города в таблицу cities: id, name, timezone. Всё обязательно, названия не повторяются.
        Номера: 1 Казань, 2 Сочи, 3 Калининград, 4 Мурманск. В Калининграде пояс Europe/Kaliningrad, в остальных
        Europe/Moscow. В apartments вместо столбца city должен быть обязательный city_id со ссылкой на cities.`,
      compare: [
        { what: "Города", sql: "SELECT id, name, timezone FROM cities" },
        { what: "Город каждой квартиры", sql: "SELECT id, city_id FROM apartments" },
        { what: "Столбцы таблицы apartments", sql: columnsOf("apartments") },
        { what: "Следующий номер в cities", sql: nextNumberOf("cities") },
      ],
      rules: [
        { what: "квартира без города", error: NOT_NULL, sql: setApartment("city_id = NULL") },
        { what: "квартира в городе 99, которого нет", error: NO_SUCH_ROW, sql: setApartment("city_id = 99") },
        { what: "два города с одним названием", error: DUPLICATE, sql: "UPDATE cities SET name = 'Казань' WHERE id = 4" },
        { what: "город без часового пояса", error: NOT_NULL, sql: "UPDATE cities SET timezone = NULL WHERE id = 4" },
        { what: "удалить город, где есть квартиры", error: STILL_USED, sql: "DELETE FROM cities WHERE id = 1" },
      ],
    },
    {
      kind: "state",
      text: `
        Создайте таблицу bookings: id, apartment_id, guest_id, check_in, check_out (дни), price_per_night, status,
        created_at (момент). Обязательно всё. Квартира и гость должны существовать, цена больше нуля, выезд позже
        заезда. status — new, confirmed или cancelled; не указан — new. created_at не указан — текущий момент.
        Номера выдаёт база, начиная с 21. Затем загрузите готовые брони: \\i 1-3/bookings.sql`,
      compare: [
        { what: "Столбцы таблицы bookings и их типы", sql: columnsOf("bookings") },
        {
          what: "Строки таблицы bookings",
          sql: "SELECT id, apartment_id, guest_id, check_in, check_out, price_per_night, status, created_at FROM bookings",
        },
        { what: "Следующий номер в bookings", sql: nextNumberOf("bookings") },
      ],
      rules: [
        { what: "обычная бронь без статуса и момента создания", sql: booking({}) },
        { what: "вторая бронь с номером 1", error: DUPLICATE, sql: booking({ id: 1 }) },
        { what: "бронь квартиры 99, которой нет", error: NO_SUCH_ROW, sql: booking({ apartment_id: 99 }) },
        { what: "бронь гостя 99, которого нет", error: NO_SUCH_ROW, sql: booking({ guest_id: 99 }) },
        { what: "бронь без квартиры", error: NOT_NULL, sql: booking({ apartment_id: "NULL" }) },
        { what: "бронь без гостя", error: NOT_NULL, sql: booking({ guest_id: "NULL" }) },
        { what: "бронь без дня заезда", error: NOT_NULL, sql: booking({ check_in: "NULL" }) },
        { what: "бронь без дня выезда", error: NOT_NULL, sql: booking({ check_out: "NULL" }) },
        { what: "бронь без цены", error: NOT_NULL, sql: booking({ price_per_night: "NULL" }) },
        { what: "бронь со статусом NULL", error: NOT_NULL, sql: booking({ status: "NULL" }) },
        { what: "бронь с created_at NULL", error: NOT_NULL, sql: booking({ created_at: "NULL" }) },
        { what: "выезд раньше заезда", error: CHECK, sql: booking({ check_out: "'2026-10-07'" }) },
        { what: "выезд в день заезда", error: CHECK, sql: booking({ check_out: "'2026-10-10'" }) },
        { what: "бронь с нулевой ценой", error: CHECK, sql: booking({ price_per_night: 0 }) },
        { what: "бронь со статусом paid", error: CHECK, sql: booking({ status: "'paid'" }) },
        {
          what: "статус по умолчанию — new",
          sql: `DO $$ BEGIN
            ${booking({})};
            IF (SELECT status FROM bookings WHERE id = 1000) <> 'new' THEN RAISE 'без статуса записалось не new'; END IF;
          END $$`,
        },
      ],
    },
    {
      kind: "state",
      text: `
        Выполните \\i 1-3/other_tables.sql — появятся удобства, платежи и отзывы.
        Создайте таблицу связи apartment_amenities: apartment_id и amenity_id. Обе ссылки обязательны и ведут
        на существующие строки, одна пара — один раз. Удалили квартиру — её удобства исчезают вместе с ней,
        а удобство, которое есть хоть в одной квартире, удалить нельзя.
        Затем загрузите связи: \\i 1-3/apartment_amenities.sql`,
      compare: [
        { what: "Удобства квартир", sql: "SELECT apartment_id, amenity_id FROM apartment_amenities" },
        { what: "Удобства", sql: "SELECT id, name FROM amenities" },
        { what: "Число платежей и отзывов", sql: "SELECT (SELECT count(*) FROM payments), (SELECT count(*) FROM reviews)" },
      ],
      rules: [
        { what: "камин в квартире 9", sql: "INSERT INTO apartment_amenities (apartment_id, amenity_id) VALUES (9, 6)" },
        { what: "одно удобство у квартиры дважды", error: DUPLICATE, sql: "INSERT INTO apartment_amenities (apartment_id, amenity_id) VALUES (9, 2)" },
        { what: "удобство 99, которого нет", error: NO_SUCH_ROW, sql: "INSERT INTO apartment_amenities (apartment_id, amenity_id) VALUES (9, 99)" },
        { what: "удобство у квартиры 99, которой нет", error: NO_SUCH_ROW, sql: "INSERT INTO apartment_amenities (apartment_id, amenity_id) VALUES (99, 1)" },
        { what: "удалить квартиру 9 вместе с её удобствами", sql: "DELETE FROM apartments WHERE id = 9" },
        { what: "удалить удобство, которое есть в квартирах", error: STILL_USED, sql: "DELETE FROM amenities WHERE id = 1" },
      ],
    },
  ],
};
