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
      ],
      variants: [
        {
          what: "у «Двушки в центре» станет три отзыва с низкой оценкой",
          sql: "INSERT INTO reviews (id, booking_id, rating) VALUES (1000, 14, 1), (1001, 15, 1)",
        },
      ],
    },
    {
      kind: "query",
      text: `
        Кто не доплатил: номер брони, имя гостя, сколько осталось заплатить.
        Стоимость брони — ночи, умноженные на цену из брони. Отменённые брони не в счёт,
        оплаченные полностью показывать не нужно.`,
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
      ],
      wrong: [
        `SELECT DISTINCT ON (a.id) a.title, g.name, b.check_in FROM bookings AS b
         JOIN apartments AS a ON a.id = b.apartment_id JOIN guests AS g ON g.id = b.guest_id
         WHERE b.status <> 'cancelled' ORDER BY a.id, b.created_at DESC`,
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
    },
  ],
};
