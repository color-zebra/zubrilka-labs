export default {
  title: "Соединяем таблицы",
  after: "1-5",
  tasks: [
    {
      kind: "query",
      ordered: true,
      text: `
        Список броней для администратора: номер брони, название квартиры, имя гостя, день заезда.
        Все брони, от раннего заезда к позднему; при равных днях — по номеру.`,
      variants: [
        {
          what: "много гостей заедут в один день",
          sql: `UPDATE bookings SET check_in = '2026-06-01' WHERE id BETWEEN 6 AND 12;
                UPDATE bookings SET check_in = '2026-06-01' WHERE id < 6`,
        },
      ],
      wrong: [
        `SELECT b.id, a.title, g.name, b.check_in FROM bookings AS b JOIN apartments AS a ON a.id = b.apartment_id
         JOIN guests AS g ON g.id = b.guest_id ORDER BY b.check_in`,
      ],
    },
    {
      kind: "query",
      text: `
        Удобства, которых нет ни в одной квартире: название.`,
      variants: [
        {
          what: "появится ещё одно ничьё удобство, а камин где-нибудь поставят",
          sql: "INSERT INTO amenities (id, name) VALUES (1000, 'сауна'); INSERT INTO apartment_amenities (apartment_id, amenity_id) VALUES (9, 6)",
        },
      ],
      right: [
        `SELECT name FROM amenities AS m WHERE NOT EXISTS (SELECT 1 FROM apartment_amenities AS x WHERE x.amenity_id = m.id)`,
      ],
      wrong: [
        `SELECT name FROM amenities WHERE id = 6`,
      ],
    },
    {
      kind: "query",
      text: `
        Пустой август: опубликованные квартиры, в которые в августе 2026 года никто не заезжал.
        Отменённая бронь — не заезд. Номер и название.`,
      variants: [
        {
          what: "у квартиры на август будет и отменённая, и действующая бронь",
          sql: `INSERT INTO bookings (id, apartment_id, guest_id, check_in, check_out, price_per_night, status)
                VALUES (1000, 6, 8, '2026-08-20', '2026-08-22', 6500, 'cancelled')`,
        },
        {
          what: "на август будет новая, ещё не подтверждённая бронь",
          sql: `INSERT INTO bookings (id, apartment_id, guest_id, check_in, check_out, price_per_night, status)
                VALUES (1000, 7, 8, '2026-08-20', '2026-08-22', 4200, 'new')`,
        },
      ],
      wrong: [
        `SELECT DISTINCT a.id, a.title FROM apartments AS a
         LEFT JOIN bookings AS b ON b.apartment_id = a.id AND b.check_in BETWEEN '2026-08-01' AND '2026-08-31'
         WHERE a.published_on IS NOT NULL AND (b.id IS NULL OR b.status = 'cancelled')`,
        `SELECT a.id, a.title FROM apartments AS a WHERE a.published_on IS NOT NULL AND NOT EXISTS (
           SELECT 1 FROM bookings AS b WHERE b.apartment_id = a.id AND b.status = 'confirmed' AND b.check_in BETWEEN '2026-08-01' AND '2026-08-31')`,
        `SELECT a.id, a.title FROM apartments AS a WHERE a.published_on IS NOT NULL AND NOT EXISTS (
           SELECT 1 FROM bookings AS b WHERE b.apartment_id = a.id AND b.check_in BETWEEN '2026-08-01' AND '2026-08-31')`,
        `SELECT a.id, a.title FROM apartments AS a WHERE NOT EXISTS (
           SELECT 1 FROM bookings AS b WHERE b.apartment_id = a.id AND b.status <> 'cancelled' AND b.check_in BETWEEN '2026-08-01' AND '2026-08-31')`,
      ],
      right: [
        `SELECT a.id, a.title FROM apartments AS a WHERE a.published_on IS NOT NULL AND NOT EXISTS (
           SELECT 1 FROM bookings AS b WHERE b.apartment_id = a.id AND b.status <> 'cancelled' AND b.check_in BETWEEN '2026-08-01' AND '2026-08-31')`,
      ],
    },
    {
      kind: "query",
      text: `
        Сверка с банком (таблица bank_transfers): поступления, которые есть только у нас или только в банке.
        Возвраты — платежи с отрицательной суммой — не показывать: их в выписке не бывает.
        Четыре столбца: наш номер платежа, наша сумма, номер в банке, сумма в банке.`,
      right: [
        `SELECT p.id, p.amount, NULL::integer, NULL::integer FROM payments AS p
         WHERE p.amount > 0 AND NOT EXISTS (SELECT 1 FROM bank_transfers AS t WHERE t.payment_id = p.id)
         UNION ALL
         SELECT NULL, NULL, t.payment_id, t.amount FROM bank_transfers AS t WHERE NOT EXISTS (SELECT 1 FROM payments AS p WHERE p.id = t.payment_id)`,
      ],
      wrong: [
        `SELECT p.id, p.amount, t.payment_id, t.amount FROM payments AS p FULL JOIN bank_transfers AS t ON t.payment_id = p.id
         WHERE (p.id IS NULL OR t.payment_id IS NULL) AND p.amount > 0`,
      ],
    },
    {
      kind: "query",
      text: `
        Двойные брони с именами: название квартиры, гость брони с меньшим номером, гость брони с большим номером.
        Отменённые брони не в счёт.`,
      wrong: [
        `SELECT a.title, g1.name, g2.name FROM bookings AS b1
         JOIN bookings AS b2 ON b2.apartment_id = b1.apartment_id AND b1.id < b2.id
          AND b1.check_in < b2.check_out AND b2.check_in < b1.check_out
         JOIN apartments AS a ON a.id = b1.apartment_id
         JOIN guests AS g1 ON g1.id = b1.guest_id JOIN guests AS g2 ON g2.id = b2.guest_id
         WHERE b1.status <> 'cancelled'`,
        `SELECT a.title, g1.name, g2.name FROM bookings AS b1
         JOIN bookings AS b2 ON b2.apartment_id = b1.apartment_id AND b1.id < b2.id
          AND b2.check_in BETWEEN b1.check_in AND b1.check_out - 1
         JOIN apartments AS a ON a.id = b1.apartment_id
         JOIN guests AS g1 ON g1.id = b1.guest_id JOIN guests AS g2 ON g2.id = b2.guest_id
         WHERE b1.status <> 'cancelled' AND b2.status <> 'cancelled'`,
      ],
      variants: [
        {
          what: "отменённой окажется вторая бронь пары, а не первая",
          sql: `INSERT INTO bookings (id, apartment_id, guest_id, check_in, check_out, price_per_night, status)
                VALUES (1000, 1, 8, '2026-06-02', '2026-06-05', 3200, 'cancelled')`,
        },
        {
          what: "вторая бронь начнётся раньше первой и накроет её целиком",
          sql: `INSERT INTO bookings (id, apartment_id, guest_id, check_in, check_out, price_per_night, status)
                VALUES (1000, 7, 8, '2026-06-20', '2026-06-26', 4200, 'confirmed')`,
        },
      ],
      right: [
        `SELECT a.title, g1.name, g2.name FROM bookings AS b1
         JOIN bookings AS b2 ON b2.apartment_id = b1.apartment_id AND b1.id < b2.id
          AND daterange(b1.check_in, b1.check_out) && daterange(b2.check_in, b2.check_out)
         JOIN apartments AS a ON a.id = b1.apartment_id
         JOIN guests AS g1 ON g1.id = b1.guest_id JOIN guests AS g2 ON g2.id = b2.guest_id
         WHERE b1.status <> 'cancelled' AND b2.status <> 'cancelled'`,
      ],
    },
    {
      kind: "query",
      text: `
        Календарь на август 2026 года: день, номер квартиры, номер брони или NULL, если ночь свободна.
        Все дни с 1 по 31 и все опубликованные квартиры, отменённые брони не в счёт.`,
      right: [
        `SELECT d.day::date, a.id, b.id FROM generate_series('2026-08-01'::date, '2026-08-31'::date, interval '1 day') AS d(day)
         CROSS JOIN apartments AS a
         LEFT JOIN bookings AS b ON b.apartment_id = a.id AND b.status <> 'cancelled' AND d.day BETWEEN b.check_in AND b.check_out - 1
         WHERE a.published_on IS NOT NULL`,
      ],
      wrong: [
        `SELECT d.day::date, a.id, b.id FROM generate_series('2026-08-01'::date, '2026-08-31'::date, interval '1 day') AS d(day)
         CROSS JOIN apartments AS a
         LEFT JOIN bookings AS b ON b.apartment_id = a.id AND b.status <> 'cancelled' AND d.day BETWEEN b.check_in AND b.check_out
         WHERE a.published_on IS NOT NULL`,
        `SELECT d.day::date, a.id, b.id FROM generate_series('2026-08-01'::date, '2026-08-31'::date, interval '1 day') AS d(day)
         CROSS JOIN apartments AS a
         LEFT JOIN bookings AS b ON b.apartment_id = a.id AND b.status <> 'cancelled' AND d.day BETWEEN b.check_in AND b.check_out - 1
         WHERE true`,
      ],
    },
  ],
};
