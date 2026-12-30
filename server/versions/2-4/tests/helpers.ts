// Готовые помощники для тестов. База настоящая: у каждого запуска тестов своя копия, и в ней уже есть чужие брони.
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.ts';
import { transaction } from '../src/db/index.ts';
import { MailClient } from '../src/jobs/mail-client.ts';

/** Новая квартира «Ключа», в которой ещё никто не жил. Возвращает её номер. */
export function newFlat(nightPrice = 5000): Promise<number> {
  return transaction(async (tx) => {
    const { rows } = await tx.query(
      `INSERT INTO flats (tenant_id, host_id, title, city, night_price)
       VALUES (1, 1, 'Для теста', 'Сочи', $1) RETURNING id`,
      [nightPrice],
    );
    return rows[0].id;
  });
}

/** Бронь прямо в базе, мимо правил сервера. Возвращает её номер. */
export function newBooking(
  flatId: number, checkIn: string, checkOut: string,
  status: 'confirmed' | 'waiting' | 'cancelled' = 'confirmed',
): Promise<number> {
  return transaction(async (tx) => {
    const { rows } = await tx.query(
      `WITH made AS (
         INSERT INTO bookings
           (tenant_id, flat_id, guest_name, guest_email, check_in, check_out,
            night_price, week_discount, free_days, price, status)
         SELECT tenant_id, id, 'Ольга', 'olga@example.com', $2, $3,
                night_price, 10, 2, night_price * ($3::date - $2::date), $4
         FROM flats WHERE id = $1
         RETURNING id, tenant_id, price
       ), paid AS (
         INSERT INTO money_entries (tenant_id, booking_id, host_id, who, amount, reason)
         SELECT tenant_id, id, 1, 'guest', price, 'booking' FROM made
       )
       SELECT id FROM made`,
      [flatId, checkIn, checkOut, status],
    );
    return rows[0].id;
  });
}

/** Что сейчас в базе: даты и цена брони, сколько за неё заплачено и сколько писем о ней ждёт отправки или отправлено. */
export function saved(bookingId: number) {
  return transaction(async (tx) => {
    const { rows } = await tx.query(
      `SELECT check_in AS "checkIn", check_out AS "checkOut", price, status,
              (SELECT sum(amount)::integer FROM money_entries
               WHERE booking_id = b.id AND who = 'guest') AS paid,
              (SELECT count(*)::integer FROM jobs
               WHERE payload->>'text' LIKE 'Бронь ' || b.id || ' %') AS letters
       FROM bookings AS b WHERE id = $1`,
      [bookingId],
    );
    return rows[0] as {
      checkIn: string; checkOut: string; price: number; status: string;
      paid: number; letters: number;
    };
  });
}

/** Настоящий сервер на свободном порту; подменена только почта. Закрывать не нужно: процесс теста закончится сам. */
export async function startServer() {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MailClient)
    .useValue({ send: async () => {} })
    .compile();
  const app = module.createNestApplication({ logger: false });
  await app.listen(0);
  const { port } = app.getHttpServer().address();
  return {
    async post(path: string, body: object) {
      const answer = await fetch(`http://localhost:${port}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { status: answer.status, body: await answer.json() };
    },
  };
}
