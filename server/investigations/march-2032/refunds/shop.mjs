// Сервер «Ключа»: снегопад, рейсы отменяют, и гости отменяют поездки. Возврат и задание вернуть деньги сервер пишет одной транзакцией.
import { database, dice, logger, wait } from "../common.mjs";

const scene = JSON.parse(process.env.SCENE);
const log = logger("server-1");
const pool = database();
const { random, pause } = dice(scene.seed);
log("INFO", "start", "ready");
await wait(Date.parse(scene.from) - Date.now());
for (;;) {
  await wait(pause(scene.every * 1000));
  const booking = 1551000 + 1 + Math.floor(random() * 6000);
  const { rows: [job] } = await pool.query(
    `WITH b AS (UPDATE bookings SET state = 'cancelled' WHERE id = $1 AND state = 'paid' RETURNING id, price),
          r AS (INSERT INTO refunds (booking_id, amount) SELECT id, price FROM b RETURNING id)
     INSERT INTO jobs (kind, payload) SELECT 'refund', jsonb_build_object('refund', id) FROM r RETURNING payload`, [booking]);
  if (job) log("INFO", "cancel", `booking=${booking} refund=${job.payload.refund}`);
}
