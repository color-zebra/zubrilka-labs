// Сервер «Ключа» и его люди: бронируют, переписываются, отменяют. Бронь и задания о письмах сервер пишет одной транзакцией.
import { database, dice, logger, wait } from "../common.mjs";

const scene = JSON.parse(process.env.SCENE);
const log = logger("server-1");
const pool = database();
const { random, pause } = dice(scene.seed);
const GALINA = 4127;

async function write(work) {
  const client = await pool.connect();
  try { await client.query("BEGIN"); const result = await work(client); await client.query("COMMIT"); return result; }
  catch (error) { await client.query("ROLLBACK"); log("ERROR", "db", error.message); }
  finally { client.release(); }
}
const letter = (client, kind, to, booking) => client.query("INSERT INTO jobs (kind, payload) VALUES ($1, $2)", [kind, { to, booking }]);
const hosts = (await pool.query("SELECT id, email FROM hosts")).rows;
const guests = (await pool.query("SELECT id, email FROM guests")).rows;
const byId = new Map(hosts.map((one) => [one.id, one]));
const guestById = new Map(guests.map((one) => [one.id, one]));
/** У одних хозяев квартира, у других целый подъезд: чаще пишут вторым. */
const someHost = () => hosts[Math.floor(hosts.length * random() ** 1.7)];
const someGuest = () => guests[Math.floor(guests.length * random())];
const recent = [];

async function book(host = someHost(), guest = someGuest(), inDays = Math.floor(pause(18))) {
  const id = await write(async (client) => {
    const { rows: [{ id }] } = await client.query("INSERT INTO bookings (host_id, guest_id, check_in, check_out) VALUES ($1, $2, current_date + $3::int, current_date + $3::int + $4::int) RETURNING id", [host.id, guest.id, inDays, 1 + Math.floor(pause(2))]);
    await letter(client, "host-booked", host.email, id);
    await letter(client, "guest-booked", guest.email, id);
    return id;
  });
  recent.push({ id, host, guest });
  if (recent.length > 900) recent.shift();
  return { id, host, guest };
}
/** Переписка: пара коротких сообщений в обе стороны. Письмо приходит о каждом. */
async function chat({ id, host, guest }) {
  for (let i = 0, n = 1 + Math.floor(pause(2.2)); i < n; i++) {
    await write((client) => letter(client, "message", (i % 2 ? guest : host).email, id));
    await wait(40_000 + pause(150_000));
  }
}
const forever = async (mean, work) => { for (;;) { await wait(pause(mean)); work().catch((error) => log("ERROR", "shop", error.message)); } };
const at = async (moment, work) => { const left = Date.parse(moment) - Date.now(); if (left < 0) return; await wait(left); await work(); };

// Переписываются те, у кого поездка скоро или кто только что забронировал.
for (const one of (await pool.query("SELECT id, host_id, guest_id FROM bookings WHERE check_in BETWEEN current_date AND current_date + 1 OR created_at > now() - interval '1 day' ORDER BY hashint4(id)")).rows)
  recent.push({ id: one.id, host: byId.get(one.host_id), guest: guestById.get(one.guest_id) });
forever(scene.every * 1000, () => book());
forever(scene.every * 700, () => chat(recent[Math.floor(random() * recent.length)]));
forever(scene.every * 9000, async () => { const one = recent[Math.floor(random() * recent.length)]; await write(async (client) => { await letter(client, "cancelled", one.host.email, one.id); await letter(client, "cancelled", one.guest.email, one.id); }); });

/** В полдень — напоминания о завтрашних заездах, гостю и хозяину. */
if (scene.remind) at(scene.remind, () => write(async (client) => {
  await client.query(`INSERT INTO jobs (lane, kind, payload)
    SELECT 'bulk', kind, jsonb_build_object('to', to_whom, 'booking', id) FROM (
      SELECT b.id, 'guest-tomorrow' AS kind, g.email AS to_whom, 1 AS part FROM bookings b JOIN guests g ON g.id = b.guest_id WHERE b.check_in = current_date + 1
      UNION ALL SELECT b.id, 'host-tomorrow', h.email, 2 FROM bookings b JOIN hosts h ON h.id = b.host_id WHERE b.check_in = current_date + 1) AS who ORDER BY id, part`);
  log("INFO", "remind", "reminders written");
}));
/** Галина: одна квартира, письма о ней. Последнее поле — через сколько дней заезд. */
for (const [moment, what, days] of scene.galina) at(moment, async () => {
  const galina = byId.get(GALINA);
  if (what === "book") await book(galina, someGuest(), days);
  if (what === "message") await write((client) => letter(client, "message", galina.email, 1548311));
  log("INFO", "galina", what);
});
log("INFO", "start", "ready");
