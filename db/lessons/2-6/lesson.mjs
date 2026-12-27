import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { ensureTemplate } from "../../cli/checkpoints.mjs";
import { runQuery, withDb, WORK_DB } from "../../cli/db.mjs";
import { freeDates, request } from "../../cli/http.mjs";
import { swap } from "../probes.mjs";

const NO_COLUMN = `
  SELECT 'В таблице bookings нет столбца guests_count с целым числом.'
  WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_name = 'bookings' AND column_name = 'guests_count' AND data_type = 'integer')`;
const pricesOf = async (database) => {
  const { rows } = await withDb(database, (db) => runQuery(db, "SELECT id, price_per_night FROM apartments"));
  return new Map(rows);
};

/** Цены, которые должны быть после спасения: прежние у всех, кроме двух хозяев, успевших поменять свои. */
async function comparePrices() {
  const [before, now] = [await pricesOf(await ensureTemplate("big")), await pricesOf(WORK_DB)];
  if (now.get("9") !== "5900" || now.get("41") !== "2900") {
    return ["У квартир 9 и 41 должны быть цены, которые хозяева поставили уже после ошибки: 5900 и 2900."];
  }
  const wrong = [...before].filter(([id, price]) => id !== "9" && id !== "41" && now.get(id) !== price);
  return wrong.length ? [`Цена не вернулась у стольких квартир: ${wrong.length}. Например, квартира ${wrong[0][0]}: сейчас ${now.get(wrong[0][0])}, а была ${wrong[0][1]}.`] : [];
}

export default {
  title: "Меняем живую таблицу",
  tasks: [
    {
      kind: "state",
      text: `
        Добавьте в bookings столбец guests_count, целое число. Пока пустой: без значения по умолчанию и без NOT NULL.
        Ждать блокировку команда должна не дольше трёх секунд.`,
      facts: [
        NO_COLUMN,
        `SELECT 'У столбца есть значение по умолчанию: старым броням приписано число, которого никто не называл.'
         FROM information_schema.columns
         WHERE table_name = 'bookings' AND column_name = 'guests_count' AND column_default IS NOT NULL`,
      ],
    },
    {
      kind: "server",
      file: "bookings.ts",
      needs: 1,
      async probe() {
        const guests = [["названо число гостей 5", 5, "5"], ["число гостей не названо", undefined, "3"]];
        for (const [what, guestsCount, expected] of guests) {
          const dates = await freeDates(9);
          const { status, body } = await request("POST", "/bookings", { apartmentId: 9, guestId: 1, ...dates, guestsCount });
          if (status !== 201) return [`Бронь, где ${what}: сервер отвечает ${status}, а должен — 201.`];
          const { rows } = await withDb(WORK_DB, (db) => db.query("SELECT guests_count FROM bookings WHERE id = $1", [body.id]));
          if (rows[0].guests_count !== expected) {
            return [`Бронь, где ${what}: в guests_count записано ${rows[0].guests_count ?? "NULL"}, а нужно ${expected}.`];
          }
        }
        return [];
      },
      right: [
        swap(["$5, $6)", "$5, COALESCE($6::integer, (SELECT rooms FROM apartments WHERE id = $1)))"], ["guestsCount ?? apartment.rooms", "guestsCount"]),
      ],
    },
    {
      kind: "state",
      needs: 1,
      ownTransaction: true,
      text: `
        Запишите в guests_count старых броней число комнат их квартиры. Порциями: не больше 50 000 номеров
        за раз, каждая порция — своя транзакция. В конце — VACUUM.`,
      facts: [
        `SELECT 'Без числа гостей остались брони, штук: ' || count(*) FROM bookings WHERE guests_count IS NULL HAVING count(*) > 0`,
        `SELECT 'Число гостей не равно числу комнат, например, у брони ' || min(b.id)
         FROM bookings AS b JOIN apartments AS a ON a.id = b.apartment_id
         WHERE b.id <= 1800000 AND b.guests_count <> a.rooms HAVING count(*) > 0`,
        `SELECT 'Одна транзакция изменила сразу много строк: ' || max(n) || '. Всё это время они были заперты.'
         FROM (SELECT count(*) AS n FROM bookings GROUP BY xmin::text) AS s HAVING max(n) > 100000`,
      ],
    },
    {
      kind: "state",
      needs: 3,
      ownTransaction: true,
      text: `
        Сделайте guests_count обязательным, не останавливая сайт: сначала правило без проверки старых строк,
        потом проверка. Ждать блокировку — не дольше трёх секунд.`,
      facts: [
        `SELECT CASE WHEN count(*) = 0 THEN 'Столбец guests_count всё ещё принимает NULL. Нужно правило NOT NULL, а не CHECK.'
                     ELSE 'Правило стоит, но старые строки им не проверены.' END
         FROM pg_constraint
         WHERE conrelid = 'bookings'::regclass AND contype = 'n'
           AND conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'bookings'::regclass AND attname = 'guests_count')]
         HAVING count(*) FILTER (WHERE convalidated) = 0`,
      ],
      // Прямой SET NOT NULL оставляет в базе то же самое: что сайт при этом стоял, видно только по файлу.
      notes: [
        {
          when: /\bSET\s+NOT\s+NULL\b/i,
          unless: /\bVALIDATE\s+CONSTRAINT\b/i,
          problem: "Столбец обязательный, но в файле прямой SET NOT NULL: пока база читает всю таблицу, с ней не работает никто. Сначала правило с NOT VALID, потом VALIDATE CONSTRAINT.",
        },
      ],
      fine: [
        {
          sql: ``,
          undo: ``,
          answer: `ALTER TABLE bookings ADD CONSTRAINT guests_count_known CHECK (guests_count IS NOT NULL) NOT VALID;
            ALTER TABLE bookings VALIDATE CONSTRAINT guests_count_known;
            ALTER TABLE bookings ALTER COLUMN guests_count SET NOT NULL`,
        },
      ],
      spoiled: [
        {
          sql: ``,
          undo: ``,
          answer: `SET lock_timeout = '3s'; ALTER TABLE bookings ALTER COLUMN guests_count SET NOT NULL`,
        },
      ],
    },
    {
      kind: "state",
      ownTransaction: true,
      text: `
        Постройте индекс для утреннего списка уборки — брони с выездом сегодня, — не останавливая запись.`,
      facts: [
        `SELECT 'Индекс ' || indexrelid::regclass || ' не достроен. Удалите его и постройте заново.'
         FROM pg_index WHERE indrelid = 'bookings'::regclass AND NOT indisvalid`,
      ],
      plans: [
        {
          what: "брони с выездом 10 сентября 2029 года",
          sql: "SELECT id, apartment_id FROM bookings WHERE check_out = '2029-09-10' AND status <> 'cancelled'",
          pages: 3000,
        },
      ],
      fine: [
        {
          sql: `DROP INDEX bookings_check_out_idx; CREATE INDEX other_idx ON bookings (check_out) WHERE status <> 'cancelled'`,
          undo: `DROP INDEX other_idx; CREATE INDEX bookings_check_out_idx ON bookings (check_out)`,
        },
      ],
    },
    {
      kind: "state",
      ownTransaction: true,
      text: `
        Сохраните копию таблицы apartments программой pg_dump, в формате -Fc, в файл 2-6/apartments.dump.`,
      async probe(files) {
        const dump = `${files}/2-6/apartments.dump`;
        if (!existsSync(dump)) return ["Файла workspace/2-6/apartments.dump нет."];
        const { stdout } = spawnSync("pg_restore", ["-l", dump], { encoding: "utf8" });
        return /TABLE DATA public apartments/.test(stdout) ? [] : ["Файл есть, но это не копия таблицы apartments в формате -Fc: pg_restore не находит в нём её строк."];
      },
    },
    {
      kind: "state",
      needs: 6,
      ownTransaction: true,
      text: `
        После 2-6/oops.sql верните квартирам цены из копии. Цены, которые хозяева поставили уже после ошибки,
        должны остаться.`,
      prepare: { sql: "\\i 2-6/oops.sql" },
      probe: comparePrices,
    },
  ],
};
