const FUTURE = "SELECT id, check_in, check_out FROM bookings WHERE apartment_id = 41 AND check_in >= '2029-09-10' ORDER BY check_in LIMIT 3";
const OLDEST = "SELECT id, guest_id, created_at FROM bookings WHERE status = 'new' ORDER BY created_at LIMIT 10";
const byEmail = (email) => `SELECT id, name FROM guests WHERE lower(email) = lower('${email}')`;
const indexExists = (name) => `SELECT to_regclass('public.${name}') IS NOT NULL`;

export default {
  title: "Первый индекс",
  tasks: [
    {
      kind: "query",
      ordered: true,
      text: `
        Все брони гостя 208205: название квартиры, день заезда, день выезда, статус. Сначала поздние заезды.`,
      wrong: [
        "SELECT a.title, b.check_in, b.check_out, b.status FROM bookings b JOIN apartments a ON a.id = b.apartment_id WHERE b.guest_id = 208205 ORDER BY b.check_in",
      ],
    },
    {
      kind: "state",
      text: `
        Постройте индекс, с которым брони одного гостя находятся без просмотра всей таблицы.`,
      plans: [{ what: "все брони одного гостя", sql: "SELECT * FROM bookings WHERE guest_id = 208205", pages: 60 }],
    },
    {
      kind: "state",
      text: `
        Постройте один индекс для страницы квартиры: три ближайшие брони квартиры, у которых заезд
        10 сентября 2029 года или позже. Запрос — в уроке. Должно хватать 15 страниц.`,
      plans: [
        { what: "три ближайшие брони квартиры 41", sql: FUTURE, pages: 15 },
        { what: "три ближайшие брони квартиры 20", sql: FUTURE.replace("41", "20"), pages: 15 },
      ],
    },
    {
      kind: "state",
      text: `
        Постройте индекс для обработчика неоплаченных броней: десять самых старых броней в статусе new.
        Запрос — в уроке. Индекс должен занимать меньше мегабайта.`,
      plans: [{ what: "десять самых старых неоплаченных броней", sql: OLDEST, pages: 40 }],
      facts: [
        `SELECT 'Индекс ' || i.indexrelid::regclass || ' занимает ' || pg_size_pretty(pg_relation_size(i.indexrelid))
                || ': в нём лежат все брони, а обработчику нужны только неоплаченные.'
         FROM pg_index AS i
         WHERE i.indrelid = 'bookings'::regclass
           AND pg_relation_size(i.indexrelid) > 1024 * 1024
           AND pg_get_indexdef(i.indexrelid) ~ '(status|created_at)'`,
      ],
    },
    {
      kind: "state",
      text: `
        Постройте один индекс, который делает две вещи: быстро находит гостя по почте, как бы её ни набрали —
        большими буквами или маленькими, — и не даёт завести второго гостя с той же почтой в другом регистре.`,
      plans: [{ what: "гость по почте GUEST208205@Example.com", sql: byEmail("GUEST208205@Example.com"), pages: 10 }],
      rules: [
        { what: "гость с новой почтой", sql: "INSERT INTO guests (name, email) VALUES ('Проверка', 'Lab.Check@example.com')" },
        {
          what: "второй гость с почтой GUEST208205@example.com, когда guest208205@example.com уже есть",
          error: "23505",
          sql: "INSERT INTO guests (name, email) VALUES ('Проверка', 'GUEST208205@example.com')",
        },
      ],
    },
    {
      kind: "state",
      needs: 3,
      text: `
        Два индекса на таблицах bookings и guests больше не нужны ни одному запросу. Найдите их и удалите.
        Первичные ключи, правило UNIQUE на почту и четыре индекса из этого урока должны остаться.`,
      facts: [
        `SELECT 'Лишние индексы ещё на месте: ' || CASE WHEN count(*) = 2 THEN 'оба' ELSE 'один из двух' END || '.'
         FROM (VALUES ('bookings_apartment_id_idx'), ('guests_email_idx')) AS extra (name)
         WHERE to_regclass('public.' || name) IS NOT NULL
         HAVING count(*) > 0`,
        `SELECT 'Пропала уникальность почты: такое правило в таблице guests было.'
         WHERE NOT (${indexExists("guests_email_key")})`,
      ],
      plans: [
        { what: "все брони одного гостя", sql: "SELECT * FROM bookings WHERE guest_id = 208205", pages: 60 },
        { what: "три ближайшие брони квартиры 41", sql: FUTURE, pages: 15 },
        { what: "десять самых старых неоплаченных броней", sql: OLDEST, pages: 40 },
        { what: "гость по почте", sql: byEmail("guest208205@example.com"), pages: 10 },
      ],
    },
  ],
};
