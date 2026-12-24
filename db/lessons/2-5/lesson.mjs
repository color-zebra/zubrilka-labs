import { withDb, WORK_DB } from "../../cli/db.mjs";
import { freeDates, raceForBooking, request } from "../../cli/http.mjs";

/** Двадцать гостей разом, несколько раз подряд: везение на втором круге кончается. */
async function race(rounds) {
  for (let i = 0; i < rounds; i++) {
    const { answers } = await raceForBooking();
    const { 201: accepted = 0, 409: refused = 0, ...other } = answers;
    if (accepted !== 1) return [`Двадцать гостей разом просили одни и те же даты, и подтверждений вышло ${accepted}. Нужно одно.`];
    if (refused !== 19) return [`Подтверждение одно, но не все остальные получили отказ 409: ${Object.entries(other).map(([status, n]) => `${status} — ${n}`).join(", ")}. Ответ 0 — это тишина.`];
  }
  return [];
}

const booking = (values) => {
  const row = { apartment_id: 9, guest_id: 1, check_in: "'2099-05-10'", check_out: "'2099-05-14'", price_per_night: 5200, ...values };
  return `INSERT INTO bookings (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).join(", ")})`;
};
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
      ],
      variants: [
        {
          what: "гость приедет в день чужого выезда",
          sql: `${booking({})}; ${booking({ check_in: "'2099-05-14'", check_out: "'2099-05-16'" })}`,
        },
        {
          what: "даты займёт ещё не оплаченная бронь",
          sql: `${booking({ status: "'confirmed'" })}; ${booking({ guest_id: 2, status: "'new'" })}`,
        },
      ],
    },
    {
      kind: "server",
      file: "bookings.ts",
      probe: () => race(3),
      wrong: [
        // Транзакция есть, а запирать некого.
        "@Post()\nasync create(@Body() body: NewBooking) {\n  const { apartmentId, guestId, checkIn, checkOut } = body;\n  const client = await pool.connect();\n  try {\n    await client.query('BEGIN');\n    const { rows: busy } = await client.query(\n      `SELECT id FROM bookings WHERE apartment_id = $1 AND status <> 'cancelled' AND check_in < $3 AND check_out > $2 FOR UPDATE`,\n      [apartmentId, checkIn, checkOut],\n    );\n    if (busy.length > 0) throw new ConflictException('Даты заняты');\n    const { rows } = await client.query(\n      `INSERT INTO bookings (apartment_id, guest_id, check_in, check_out, price_per_night) VALUES ($1, $2, $3, $4, 5200) RETURNING id, status`,\n      [apartmentId, guestId, checkIn, checkOut],\n    );\n    await client.query('COMMIT');\n    return rows[0];\n  } catch (error) {\n    await client.query('ROLLBACK');\n    throw error;\n  } finally {\n    client.release();\n  }\n}\n",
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
      ],
      rules: [
        { what: "бронь на свободные даты", sql: booking({}) },
        { what: "заезд в день чужого выезда", sql: `${booking({})}; ${booking({ check_in: "'2099-05-14'", check_out: "'2099-05-16'" })}` },
        { what: "те же даты в другой квартире", sql: `${booking({})}; ${booking({ apartment_id: 10 })}` },
        { what: "вторая бронь на те же даты, если первая отменена", sql: `${booking({ status: "'cancelled'" })}; ${booking({})}` },
        { what: "вторая бронь внутри чужих дат", error: OVERLAP, sql: `${booking({})}; ${booking({ guest_id: 2, check_in: "'2099-05-11'", check_out: "'2099-05-12'" })}` },
        { what: "новая неоплаченная бронь поверх подтверждённой", error: OVERLAP, sql: `${booking({ status: "'confirmed'" })}; ${booking({ guest_id: 2, status: "'new'" })}` },
      ],
    },
    {
      kind: "server",
      file: "bookings.ts",
      needs: 3,
      async probe() {
        const problems = await race(3);
        if (problems.length) return problems;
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
      ],
    },
  ],
};
