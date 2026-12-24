import { runQuery, withDb, WORK_DB } from "../../cli/db.mjs";
import { countQueries, forgottenTransactions, request } from "../../cli/http.mjs";

const NEXT = (id) => `
  SELECT id, check_in, check_out, status FROM bookings
  WHERE apartment_id = ${id} AND check_in >= '2029-09-10' AND status <> 'cancelled' ORDER BY check_in`;

// Проверка нарочно говорит о симптоме, а не о причине: её и надо найти.
export default {
  title: "Разбор аварии",
  tasks: [
    {
      kind: "server",
      file: "bookings.ts",
      async probe() {
        const before = await forgottenTransactions();
        const cancel = async () => (await request("POST", "/bookings/8/cancel", null, 3000)).status;
        const answers = [...(await Promise.all([cancel(), cancel()])), await cancel()];
        if (answers.includes(0)) return ["Повторная отмена брони 8 всё ещё не отвечает."];
        if (answers.some((status) => status >= 500)) return [`На повторную отмену брони 8 сервер отвечает ${answers.join(", ")}.`];
        const left = await forgottenTransactions();
        return left > 0 && left >= before ? ["Сервер ответил, но причина на месте: следующая отмена этой брони снова зависнет."] : [];
      },
    },
    {
      kind: "state",
      ownTransaction: true,
      text: `
        Страница квартиры отвечает медленно. Найдите причину и устраните её.`,
      plans: [
        { sql: NEXT(20), pages: 40, slow: "Страница квартиры всё ещё медленная." },
      ],
      leftovers: `
        SELECT 'Страница квартиры быстрая, но в базе остался след аварии: недоделанная вещь, которая никому не нужна.'
        FROM pg_index WHERE indrelid = 'bookings'::regclass AND NOT indisvalid`,
    },
    {
      kind: "server",
      file: "owners.ts",
      async probe() {
        const { response, queries } = await countQueries("GET", "/owners/2/apartments");
        if (response.status !== 200 || !Array.isArray(response.body)) return [`Кабинет отвечает ${response.status}. Причина — в журнале: docker compose logs server`];
        const expected = await withDb(WORK_DB, async (db) => (await runQuery(db, `
          SELECT a.id, r.rating, r.body
          FROM apartments AS a
          LEFT JOIN (
            SELECT b.apartment_id, r.rating, r.body,
                   row_number() OVER (PARTITION BY b.apartment_id ORDER BY r.created_at DESC, r.id DESC) AS place
            FROM bookings AS b JOIN reviews AS r ON r.booking_id = b.id
            WHERE b.apartment_id IN (SELECT id FROM apartments WHERE owner_id = 2)
          ) AS r ON r.apartment_id = a.id AND r.place = 1
          WHERE a.owner_id = 2 ORDER BY a.id`)).rows);
        const mine = response.body.map(({ id, lastReview }) => [id, lastReview?.rating, lastReview?.body]);
        const i = expected.findIndex((row, index) => row.some((value, j) => value !== (mine[index]?.[j] == null ? null : String(mine[index][j]))));
        if (i >= 0) return [`У квартиры ${expected[i][0]} последний отзыв не тот, что был: оценка ${expected[i][1]}.`];
        const extra = response.body.flatMap(({ lastReview }) => Object.keys(lastReview ?? {})).find((name) => !["rating", "body"].includes(name));
        if (extra) return [`В последнем отзыве появилось лишнее поле ${extra}. Ответ кабинета должен остаться прежним.`];
        if (!response.body.some(({ bookings }) => bookings?.length > 0)) return ["Из кабинета пропали брони."];
        return queries > 5 ? ["Кабинет всё ещё медленный."] : [];
      },
    },
    {
      kind: "state",
      text: `
        Сделайте так, чтобы такую забытую транзакцию база через 30 секунд закрывала сама.
        Настройка — для всей базы klyuch.`,
      facts: [
        `SELECT 'У базы нет такой настройки.'
         WHERE NOT EXISTS (
           SELECT 1 FROM pg_db_role_setting AS s, unnest(s.setconfig) AS line
           WHERE s.setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())
             AND line LIKE 'idle_in_transaction_session_timeout=%')`,
        `SELECT 'Срок должен быть 30 секунд, а стоит ' || split_part(line, '=', 2) || '.'
         FROM pg_db_role_setting AS s, unnest(s.setconfig) AS line
         WHERE s.setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())
           AND line LIKE 'idle_in_transaction_session_timeout=%'
           AND line !~ '=(30s|30000|30000ms|0.5min|30 s)$'`,
      ],
    },
  ],
};
