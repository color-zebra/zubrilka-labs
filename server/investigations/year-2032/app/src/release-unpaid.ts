import { now } from './clock.ts';
import { query } from './db/db.ts';
import { log } from './log.ts';

// Раз в десять минут: бронь, которую за час не оплатили, снимаем, её ночи снова открыты.
const released = await query(
  `WITH late AS (UPDATE bookings SET status = 'expired' WHERE status = 'unpaid' AND placed_at < $1::timestamptz - interval '1 hour' RETURNING flat_id, first_night)
   DELETE FROM closed_days AS d USING late WHERE d.flat_id = late.flat_id AND d.first_night = late.first_night AND d.closed_by = 'booking' RETURNING d.id`,
  [now()],
);
log('INFO', 'unpaid', `done, released ${released.length}`);
process.exit(0);
