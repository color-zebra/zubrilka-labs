export default {
  title: "Отчёты для хозяина",
  after: "1-6",
  tasks: [
    {
      kind: "query",
      ordered: true,
      text: `
        Доход каждого хозяина: имя и сумма всех платежей по его квартирам, возвраты вычитаются.
        В отчёте все хозяева; у кого платежей не было — 0. Сначала самый большой доход.`,
      wrong: [
        `SELECT o.name, COALESCE(sum(p.amount), 0) FROM owners AS o LEFT JOIN apartments AS a ON a.owner_id = o.id
         LEFT JOIN bookings AS b ON b.apartment_id = a.id AND b.status <> 'cancelled'
         LEFT JOIN payments AS p ON p.booking_id = b.id GROUP BY o.id ORDER BY 2 DESC`,
        `SELECT o.name, COALESCE(sum(p.amount), 0) FROM owners AS o LEFT JOIN apartments AS a ON a.owner_id = o.id
         LEFT JOIN bookings AS b ON b.apartment_id = a.id
         LEFT JOIN payments AS p ON p.booking_id = b.id GROUP BY o.name ORDER BY 2 DESC`,
        `SELECT o.name, COALESCE(sum(p.amount), 0) FROM owners AS o JOIN apartments AS a ON a.owner_id = o.id
         JOIN bookings AS b ON b.apartment_id = a.id JOIN payments AS p ON p.booking_id = b.id GROUP BY o.id ORDER BY 2 DESC`,
        `SELECT o.name, sum(p.amount) FROM owners AS o LEFT JOIN apartments AS a ON a.owner_id = o.id
         LEFT JOIN bookings AS b ON b.apartment_id = a.id LEFT JOIN payments AS p ON p.booking_id = b.id GROUP BY o.id ORDER BY 2 DESC`,
        `SELECT o.name, COALESCE(sum(p.amount), 0) FROM owners AS o LEFT JOIN apartments AS a ON a.owner_id = o.id
         LEFT JOIN bookings AS b ON b.apartment_id = a.id LEFT JOIN payments AS p ON p.booking_id = b.id AND p.amount > 0 GROUP BY o.id ORDER BY 2 DESC`,
      ],
      variants: [
        {
          what: "за отменённую бронь удержат часть денег",
          sql: "INSERT INTO payments (id, booking_id, amount) VALUES (1000, 17, 5000)",
        },
        {
          what: "у хозяина появится тёзка",
          sql: `INSERT INTO owners (id, name, joined_on) VALUES (1000, 'Тимур Галеев', '2026-09-10');
                INSERT INTO apartments (id, owner_id, city_id, title, address, rooms, area, price_per_night)
                VALUES (1000, 1000, 1, 'Новая квартира', 'Садовая, 14', 1, 40, 3000);
                INSERT INTO bookings (id, apartment_id, guest_id, check_in, check_out, price_per_night)
                VALUES (1000, 1000, 8, '2026-09-20', '2026-09-21', 3000);
                INSERT INTO payments (id, booking_id, amount) VALUES (1000, 1000, 3000)`,
        },
      ],
    },
    {
      kind: "query",
      ordered: true,
      text: `
        Квартиры, у которых не меньше двух отзывов: название, число отзывов и средняя оценка,
        округлённая до одного знака после запятой. Сначала лучшие.`,
      wrong: [
        `SELECT a.title, count(*), round(avg(r.rating), 1) FROM apartments AS a
         JOIN bookings AS b ON b.apartment_id = a.id JOIN reviews AS r ON r.booking_id = b.id
         GROUP BY a.id HAVING count(*) >= 2 ORDER BY 2 DESC, 3 DESC`,
        `SELECT a.title, count(*), avg(r.rating) FROM apartments AS a
         JOIN bookings AS b ON b.apartment_id = a.id JOIN reviews AS r ON r.booking_id = b.id
         GROUP BY a.id HAVING count(*) >= 2 ORDER BY 3 DESC, 2 DESC, a.title`,
        `SELECT a.title, count(r.body), round(avg(r.rating), 1) FROM apartments AS a
         JOIN bookings AS b ON b.apartment_id = a.id JOIN reviews AS r ON r.booking_id = b.id
         GROUP BY a.id HAVING count(*) >= 2 ORDER BY 3 DESC, 2 DESC, a.title`,
      ],
      variants: [
        {
          what: "у «Двушки в центре» станет три отзыва с низкой оценкой",
          sql: "INSERT INTO reviews (id, booking_id, rating) VALUES (1000, 14, 1), (1001, 15, 1)",
        },
      ],
      right: [
        `SELECT a.title, count(*), round(avg(r.rating), 1) FROM apartments AS a
         JOIN bookings AS b ON b.apartment_id = a.id JOIN reviews AS r ON r.booking_id = b.id
         GROUP BY a.id HAVING count(*) >= 2 ORDER BY 3 DESC, 2 DESC, a.title`,
      ],
    },
    {
      kind: "query",
      text: `
        Кто не доплатил: номер брони, имя гостя, сколько осталось заплатить.
        Стоимость брони — ночи, умноженные на цену из брони. Отменённые брони не в счёт,
        оплаченные полностью показывать не нужно.`,
      variants: [
        {
          what: "гость заплатит больше, чем стоит бронь",
          sql: "INSERT INTO payments (id, booking_id, amount) VALUES (1000, 1, 500)",
        },
      ],
      right: [
        `SELECT b.id, g.name, (b.check_out - b.check_in) * b.price_per_night - COALESCE(sum(p.amount), 0) FROM bookings AS b
         JOIN guests AS g ON g.id = b.guest_id LEFT JOIN payments AS p ON p.booking_id = b.id
         WHERE b.status <> 'cancelled' GROUP BY b.id, g.id
         HAVING (b.check_out - b.check_in) * b.price_per_night - COALESCE(sum(p.amount), 0) > 0`,
      ],
      wrong: [
        `SELECT b.id, g.name, (b.check_out - b.check_in) * b.price_per_night - COALESCE(sum(p.amount), 0) FROM bookings AS b
         JOIN guests AS g ON g.id = b.guest_id LEFT JOIN payments AS p ON p.booking_id = b.id
         WHERE b.status <> 'cancelled' GROUP BY b.id, g.id
         HAVING (b.check_out - b.check_in) * b.price_per_night - COALESCE(sum(p.amount), 0) <> 0`,
        `SELECT b.id, g.name, (b.check_out - b.check_in) * b.price_per_night - sum(p.amount) FROM bookings AS b
         JOIN guests AS g ON g.id = b.guest_id LEFT JOIN payments AS p ON p.booking_id = b.id
         WHERE b.status <> 'cancelled' GROUP BY b.id, g.id
         HAVING (b.check_out - b.check_in) * b.price_per_night - sum(p.amount) > 0`,
      ],
    },
    {
      kind: "query",
      text: `
        Загрузка в августе 2026 года: название и число занятых ночей каждой опубликованной квартиры,
        у пустых — 0. Ночь, на которую записаны две брони, занята один раз. Отменённые брони не в счёт.`,
      variants: [
        {
          what: "бронь начнётся в июле или закончится в сентябре",
          sql: `INSERT INTO bookings (id, apartment_id, guest_id, check_in, check_out, price_per_night, status)
                VALUES (1000, 9, 8, '2026-07-29', '2026-08-02', 5200, 'confirmed'),
                       (1001, 7, 8, '2026-08-30', '2026-09-03', 4200, 'confirmed')`,
        },
      ],
      wrong: [
        `SELECT a.title, count(DISTINCT d.day) FROM apartments AS a
         LEFT JOIN bookings AS b ON b.apartment_id = a.id AND b.status <> 'cancelled'
          AND b.check_in BETWEEN '2026-08-01' AND '2026-08-31'
         LEFT JOIN LATERAL generate_series(b.check_in, b.check_out - 1, interval '1 day') AS d(day) ON true
         WHERE a.published_on IS NOT NULL GROUP BY a.id`,
        `SELECT a.title, count(b.id) FROM apartments AS a
         CROSS JOIN generate_series('2026-08-01'::date, '2026-08-31'::date, interval '1 day') AS d(day)
         LEFT JOIN bookings AS b ON b.apartment_id = a.id AND b.status <> 'cancelled' AND d.day >= b.check_in AND d.day < b.check_out
         WHERE a.published_on IS NOT NULL GROUP BY a.id`,
      ],
      right: [
        `SELECT a.title, count(DISTINCT CASE WHEN b.id IS NOT NULL THEN d.day END) FROM apartments AS a
         CROSS JOIN generate_series('2026-08-01'::date, '2026-08-31'::date, interval '1 day') AS d(day)
         LEFT JOIN bookings AS b ON b.apartment_id = a.id AND b.status <> 'cancelled' AND d.day >= b.check_in AND d.day < b.check_out
         WHERE a.published_on IS NOT NULL GROUP BY a.id`,
      ],
    },
    {
      kind: "query",
      text: `
        Последняя бронь каждой квартиры: название, имя гостя, день заезда.
        Последняя — та, где заезд позже всех. Отменённые брони не в счёт; квартиры без броней не показывать.`,
      right: [
        `SELECT DISTINCT ON (a.id) a.title, g.name, b.check_in FROM bookings AS b
         JOIN apartments AS a ON a.id = b.apartment_id JOIN guests AS g ON g.id = b.guest_id
         WHERE b.status <> 'cancelled' ORDER BY a.id, b.check_in DESC`,
        `SELECT a.title, g.name, b.check_in FROM bookings AS b
         JOIN apartments AS a ON a.id = b.apartment_id JOIN guests AS g ON g.id = b.guest_id
         WHERE b.status <> 'cancelled' AND NOT EXISTS (SELECT 1 FROM bookings AS later WHERE later.apartment_id = b.apartment_id
           AND later.check_in > b.check_in AND later.status <> 'cancelled')`,
      ],
      wrong: [
        `SELECT DISTINCT ON (a.id) a.title, g.name, b.check_in FROM bookings AS b
         JOIN apartments AS a ON a.id = b.apartment_id JOIN guests AS g ON g.id = b.guest_id
         WHERE b.status <> 'cancelled' ORDER BY a.id, b.created_at DESC`,
        `SELECT a.title, g.name, b.check_in FROM bookings AS b
         JOIN apartments AS a ON a.id = b.apartment_id JOIN guests AS g ON g.id = b.guest_id
         WHERE NOT EXISTS (SELECT 1 FROM bookings AS later WHERE later.apartment_id = b.apartment_id
           AND later.check_in > b.check_in)`,
        `SELECT a.title, g.name, b.check_in FROM bookings AS b
         JOIN apartments AS a ON a.id = b.apartment_id JOIN guests AS g ON g.id = b.guest_id
         WHERE b.status <> 'cancelled' AND NOT EXISTS (SELECT 1 FROM bookings AS later WHERE later.apartment_id = b.apartment_id
           AND later.check_in > b.check_in)`,
      ],
      variants: [
        {
          what: "бронь с ранним заездом запишут позже других",
          sql: `INSERT INTO bookings (id, apartment_id, guest_id, check_in, check_out, price_per_night, status, created_at)
                VALUES (1000, 7, 8, '2026-06-10', '2026-06-12', 4200, 'confirmed', '2026-09-09 12:00+03')`,
        },
      ],
    },
    {
      kind: "query",
      ordered: true,
      text: `
        Деньги по месяцам: первый день месяца, сумма платежей за месяц и сумма с начала работы
        до конца этого месяца. От раннего месяца к позднему.`,
      right: [
        `SELECT date_trunc('month', paid_at), sum(amount), sum(sum(amount)) OVER (ORDER BY date_trunc('month', paid_at)) FROM payments
         GROUP BY 1 ORDER BY 1`,
      ],
      wrong: [
        `SELECT date_trunc('month', paid_at), sum(amount), sum(sum(amount)) OVER (ORDER BY date_trunc('month', paid_at)) FROM payments
         GROUP BY 1 ORDER BY 1 DESC`,
        `SELECT date_trunc('month', paid_at), sum(amount), sum(sum(amount)) OVER (ORDER BY date_trunc('month', paid_at)) FROM payments WHERE amount > 0
         GROUP BY 1 ORDER BY 1`,
      ],
    },
  ],
};
