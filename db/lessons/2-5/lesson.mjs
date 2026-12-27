import { withDb, WORK_DB } from "../../cli/db.mjs";
import { freeDates, raceForBooking, request, sleep } from "../../cli/http.mjs";
import { swap } from "../probes.mjs";

/** Двадцать гостей разом, несколько раз подряд: везение на втором круге кончается. */
async function race(rounds) {
  for (let i = 0; i < rounds; i++) {
    const { answers } = await raceForBooking();
    const { 201: accepted = 0, 409: refused = 0, ...other } = answers;
    if (accepted !== 1) return [`Двадцать гостей разом просили одни и те же даты, и подтверждений вышло ${accepted}. Нужно одно.`];
    if (refused !== 19) {
      const others = Object.entries(other).map(([status, n]) => (status === "0" ? `не дождались ответа — ${n}` : `получили ${status} — ${n}`));
      return [`Подтверждение одно, но отказ 409 получили не все остальные гости: ${others.join(", ")}.`];
    }
  }
  return [];
}

/**
 * Сосед занимает первую ночь, гость просит все три, и тогда сосед добавляет ещё две и подтверждает. Простая вставка в этот миг
 * держит свою строку и ждёт чужую, а сосед ждёт её: взаимоблокировка наступает каждый раз, а не как повезёт.
 */
async function bookBesideNeighbor() {
  const { checkIn, checkOut } = await freeDates(9);
  return withDb(WORK_DB, async (db) => {
    const occupy = (from, to) => db.query(`INSERT INTO bookings (apartment_id, guest_id, check_in, check_out, price_per_night) VALUES (9, 2, ${from}, ${to}, 5200)`);
    const nextDay = `'${checkIn}'::date + 1`;
    await db.query("BEGIN");
    await occupy(`'${checkIn}'`, nextDay);
    const guest = request("POST", "/bookings", { apartmentId: 9, guestId: 1, checkIn, checkOut });
    for (let i = 0; i < 40; i++) {
      const { rows } = await db.query("SELECT 1 FROM pg_stat_activity WHERE pg_backend_pid() = ANY (pg_blocking_pids(pid))");
      if (rows.length > 0) break;
      await sleep(50);
    }
    try {
      await occupy(nextDay, `'${checkOut}'`);
      await db.query("COMMIT");
      const { status } = await guest;
      return status === 409 ? [] : [`Пока гость бронировал, те же даты занял сосед. Гость должен получить отказ 409, а сервер ответил ${status || "тишиной"}. Причина — в журнале: docker compose logs server`];
    } catch (error) {
      await db.query("ROLLBACK");
      return [`Два гостя заперли друг друга, и база прервала соседа: ${error.message}.`];
    } finally {
      await guest;
      await db.query(`DELETE FROM bookings WHERE apartment_id = 9 AND check_in >= '${checkIn}'`);
    }
  });
}

const booking = (values) => {
  const row = { apartment_id: 9, guest_id: 1, check_in: "'2099-05-10'", check_out: "'2099-05-14'", price_per_night: 5200, ...values };
  return `INSERT INTO bookings (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).join(", ")})`;
};
/** Квартира 10 в эти дни свободна. Гость заехал до «сегодня», а уедет после. */
const stillHere = (values) => booking({ apartment_id: 10, check_in: "'2029-09-05'", check_out: "'2029-09-15'", ...values });
const OVERLAP = "23P01";

export default {
  title: "Двойная бронь",
  tasks: [
    {
      kind: "query",
      text: `
        Пары броней, которые мешают друг другу: одна квартира, пересекаются ночи, обе не отменены
        и обе заканчиваются после 10 сентября 2029 года.
        Столбцы: номер квартиры, меньший номер брони, больший номер брони.`,
      wrong: [
        `SELECT a.apartment_id, a.id, b.id FROM bookings a JOIN bookings b ON b.apartment_id = a.apartment_id AND a.id < b.id
           AND a.check_in <= b.check_out AND b.check_in <= a.check_out
         WHERE a.status <> 'cancelled' AND b.status <> 'cancelled' AND a.check_out > '2029-09-10' AND b.check_out > '2029-09-10'`,
        `SELECT a.apartment_id, a.id, b.id FROM bookings a JOIN bookings b ON b.apartment_id = a.apartment_id AND a.id < b.id
           AND a.check_in < b.check_out AND b.check_in < a.check_out
         WHERE a.status = 'confirmed' AND b.status = 'confirmed' AND a.check_out > '2029-09-10' AND b.check_out > '2029-09-10'`,
        `SELECT a.apartment_id, a.id, b.id FROM bookings a JOIN bookings b ON b.apartment_id = a.apartment_id AND a.id < b.id
           AND daterange(a.check_in, a.check_out) && daterange(b.check_in, b.check_out)
         WHERE a.status <> 'cancelled' AND b.status <> 'cancelled' AND a.check_in >= '2029-09-10' AND b.check_in >= '2029-09-10'`,
      ],
      variants: [
        {
          what: "гость приедет в день чужого выезда",
          sql: `${booking({})}; ${booking({ check_in: "'2099-05-14'", check_out: "'2099-05-16'" })}`,
        },
        {
          what: "одна из броней началась до 10 сентября и ещё не кончилась",
          sql: `${stillHere({})}; ${stillHere({ guest_id: 2, check_in: "'2029-09-12'" })}`,
        },
        {
          what: "даты займёт ещё не оплаченная бронь",
          sql: `${booking({ status: "'confirmed'" })}; ${booking({ guest_id: 2, status: "'new'" })}`,
        },
      ],
      right: [
        `SELECT a.apartment_id, a.id, b.id FROM bookings a JOIN bookings b ON b.apartment_id = a.apartment_id AND a.id < b.id
           AND daterange(a.check_in, a.check_out) && daterange(b.check_in, b.check_out)
         WHERE a.status <> 'cancelled' AND b.status <> 'cancelled' AND a.check_out > '2029-09-10' AND b.check_out > '2029-09-10'`,
      ],
    },
    {
      kind: "server",
      file: "bookings.ts",
      probe: () => race(3),
      wrong: [
        // Транзакция есть, а запирать некого.
        "@Post()\nasync create(@Body() body: NewBooking) {\n  const { apartmentId, guestId, checkIn, checkOut } = body;\n  const client = await pool.connect();\n  try {\n    await client.query('BEGIN');\n    const { rows: busy } = await client.query(\n      `SELECT id FROM bookings WHERE apartment_id = $1 AND status <> 'cancelled' AND check_in < $3 AND check_out > $2 FOR UPDATE`,\n      [apartmentId, checkIn, checkOut],\n    );\n    if (busy.length > 0) throw new ConflictException('Даты заняты');\n    const { rows } = await client.query(\n      `INSERT INTO bookings (apartment_id, guest_id, check_in, check_out, price_per_night) VALUES ($1, $2, $3, $4, 5200) RETURNING id, status`,\n      [apartmentId, guestId, checkIn, checkOut],\n    );\n    await client.query('COMMIT');\n    return rows[0];\n  } catch (error) {\n    await client.query('ROLLBACK');\n    throw error;\n  } finally {\n    client.release();\n  }\n}\n",
        // Соединения не возвращаются, и гостям они кончаются.
        swap(["    client.release();\n", ""]),
      ],
      right: [
        swap(["await client.query('BEGIN');", "await client.query('BEGIN');\n    await client.query('SELECT pg_advisory_xact_lock($1)', [apartmentId]);"], ["       WHERE id = $1\n       FOR UPDATE`", "       WHERE id = $1`"]),
      ],
    },
    {
      kind: "state",
      text: `
        В каждой паре из задания 1 отмените бронь с большим номером. Затем поставьте в таблицу правило:
        две неотменённые брони одной квартиры не могут пересекаться, если выезд после 10 сентября 2029 года.`,
      facts: [
        `SELECT 'Отменено лишнее: бронь ' || id || ' была первой в своей паре.'
         FROM bookings WHERE id IN (1804284, 1733033) AND status = 'cancelled'`,
        `SELECT 'Отменена прошлая бронь ' || id || ': гость давно уехал. В UPDATE не хватает условия на день выезда.'
         FROM bookings WHERE id = 15 AND status = 'cancelled'`,
      ],
      spoiled: [
        // В UPDATE нет условия на день выезда: отменяются и столкновения прошлых лет.
        { sql: "UPDATE bookings SET status = 'cancelled' WHERE id = 15", undo: "UPDATE bookings SET status = 'confirmed' WHERE id = 15" },
        {
          sql: `ALTER TABLE bookings DROP CONSTRAINT bookings_no_overlap; ALTER TABLE bookings ADD CONSTRAINT bookings_no_overlap
            EXCLUDE USING gist (apartment_id WITH =, daterange(check_in, check_out) WITH &&) WHERE (status <> 'cancelled' AND check_in >= '2029-09-10')`,
          undo: `ALTER TABLE bookings DROP CONSTRAINT bookings_no_overlap; ALTER TABLE bookings ADD CONSTRAINT bookings_no_overlap
            EXCLUDE USING gist (apartment_id WITH =, daterange(check_in, check_out) WITH &&) WHERE (status <> 'cancelled' AND check_out > '2029-09-10')`,
        },
      ],
      rules: [
        { what: "бронь на свободные даты", sql: booking({}) },
        { what: "заезд в день чужого выезда", sql: `${booking({})}; ${booking({ check_in: "'2099-05-14'", check_out: "'2099-05-16'" })}` },
        { what: "те же даты в другой квартире", sql: `${booking({})}; ${booking({ apartment_id: 10 })}` },
        { what: "вторая бронь на те же даты, если первая отменена", sql: `${booking({ status: "'cancelled'" })}; ${booking({})}` },
        { what: "бронь, которая началась до 10 сентября и ещё не кончилась", sql: stillHere({}) },
        { what: "вторая бронь поверх той, что началась до 10 сентября и ещё не кончилась", error: OVERLAP, sql: `${stillHere({})}; ${stillHere({ guest_id: 2, check_in: "'2029-09-12'" })}` },
        { what: "вторая бронь внутри чужих дат", error: OVERLAP, sql: `${booking({})}; ${booking({ guest_id: 2, check_in: "'2099-05-11'", check_out: "'2099-05-12'" })}` },
        { what: "новая неоплаченная бронь поверх подтверждённой", error: OVERLAP, sql: `${booking({ status: "'confirmed'" })}; ${booking({ guest_id: 2, status: "'new'" })}` },
      ],
    },
    {
      kind: "server",
      file: "bookings.ts",
      needs: 3,
      async probe() {
        for (const step of [() => race(3), bookBesideNeighbor]) {
          const problems = await step();
          if (problems.length) return problems;
        }
        // Хозяин правит квартиру: его транзакция открыта, а гость в это время бронирует.
        const dates = await freeDates(9);
        const waited = await withDb(WORK_DB, async (db) => {
          await db.query("BEGIN");
          await db.query("UPDATE apartments SET price_per_night = price_per_night WHERE id = 9");
          const { status } = await request("POST", "/bookings", { apartmentId: 9, guestId: 1, ...dates }, 3000);
          await db.query("ROLLBACK");
          return status === 0;
        });
        return waited ? ["Двойных броней нет, но пока хозяин меняет цену квартиры, гость не может её забронировать: запрос ждёт запертую строку квартиры."] : [];
      },
      wrong: [
        // Простая вставка под ограничением: взаимоблокировки и 500.
        "@Post()\nasync create(@Body() body: NewBooking) {\n  const { apartmentId, guestId, checkIn, checkOut } = body;\n  const { rows } = await pool.query(\n    `INSERT INTO bookings (apartment_id, guest_id, check_in, check_out, price_per_night) VALUES ($1, $2, $3, $4, 5200) RETURNING id, status`,\n    [apartmentId, guestId, checkIn, checkOut],\n  );\n  return rows[0];\n}\n",
        // Отказ ограничения поймали, а взаимоблокировку — нет.
        swap(["     ON CONFLICT DO NOTHING\n", ""], ["apartments[0].price_per_night],\n  );", "apartments[0].price_per_night],\n  ).catch((error) => {\n    if (error.code === '23P01') throw new ConflictException('Даты заняты');\n    throw error;\n  });"]),
      ],
    },
    {
      kind: "query",
      text: `
        Одной командой примените промокод FIRST100 к брони 1784794: увеличьте uses_count и запишите строку
        в promo_uses. Скидка — процент промокода от стоимости всей брони. Использований не больше max_uses:
        когда они кончились, не меняется ничего.`,
      given: `
        DELETE FROM promo_uses WHERE promo_code_id = 3;
        UPDATE promo_codes SET uses_count = 99 WHERE id = 3`,
      probe: `
        SELECT 'использований ' || uses_count FROM promo_codes WHERE id = 3
        UNION ALL
        SELECT format('бронь %s, гость %s, скидка %s', booking_id, guest_id, discount) FROM promo_uses WHERE promo_code_id = 3`,
      race: {
        what: "последнее использование в ту же секунду забирает другой гость",
        tables: ["promo_codes", "promo_uses"],
        neighbor: `
          UPDATE promo_codes SET uses_count = uses_count + 1 WHERE id = 3;
          INSERT INTO promo_uses (booking_id, promo_code_id, guest_id, discount) SELECT id, 3, guest_id, 1000 FROM bookings WHERE id = 1785591`,
      },
      variants: [
        { what: "хозяин после брони поднял цену квартиры", sql: "UPDATE apartments SET price_per_night = price_per_night + 1000 WHERE id = 9" },
        { what: "все сто использований уже потрачены", sql: "UPDATE promo_codes SET uses_count = 100 WHERE id = 3" },
        {
          what: "этот гость уже применял промокод к другой брони",
          sql: "INSERT INTO promo_uses (booking_id, promo_code_id, guest_id, discount) VALUES (1202890, 3, 208205, 100)",
        },
      ],
      wrong: [
        `UPDATE promo_codes SET uses_count = uses_count + 1 WHERE code = 'FIRST100' AND uses_count < max_uses;
         INSERT INTO promo_uses (booking_id, promo_code_id, guest_id, discount) VALUES (1784794, 3, 208205, 4160)`,
        `WITH used AS (UPDATE promo_codes SET uses_count = uses_count + 1 WHERE code = 'FIRST100' RETURNING id)
         INSERT INTO promo_uses (booking_id, promo_code_id, guest_id, discount) SELECT 1784794, id, 208205, 4160 FROM used`,
        // Цена взята из квартиры, а не из брони.
        `WITH used AS (UPDATE promo_codes SET uses_count = uses_count + 1 WHERE code = 'FIRST100' AND uses_count < max_uses RETURNING id, percent)
         INSERT INTO promo_uses (booking_id, promo_code_id, guest_id, discount)
         SELECT b.id, used.id, b.guest_id, a.price_per_night * (b.check_out - b.check_in) * used.percent / 100
         FROM used CROSS JOIN bookings AS b JOIN apartments AS a ON a.id = b.apartment_id WHERE b.id = 1784794`,
        // Предел проверяют до того, как заперли строку промокода.
        `WITH added AS (
           INSERT INTO promo_uses (booking_id, promo_code_id, guest_id, discount)
           SELECT b.id, p.id, b.guest_id, (b.check_out - b.check_in) * b.price_per_night * p.percent / 100
           FROM promo_codes AS p JOIN bookings AS b ON b.id = 1784794 WHERE p.code = 'FIRST100' AND p.uses_count < p.max_uses
           RETURNING promo_code_id)
         UPDATE promo_codes AS p SET uses_count = uses_count + 1 FROM added WHERE p.id = added.promo_code_id`,
      ],
      right: [
        swap(["used.percent / 100", "used.percent / 100.0"]),
      ],
    },
  ],
};
