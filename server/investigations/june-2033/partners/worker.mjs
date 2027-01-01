// Исполнитель сообщений: шлёт партнёрам «квартира изменилась». Не ответили — повторит позже. Несколько ждущих сообщений об одной квартире сворачивает в последнее.
import { database, dice, logger, wait } from "../../march-2032/common.mjs";

const WORLD = process.env.WORLD;
const log = logger("notify");
const pool = database();
const { random } = dice(Math.round(Date.now() / 1000));

async function send({ id, partner, apartment, tries }) {
  const began = performance.now();
  // Мир lost: сообщение отмечено отправленным, а партнёр его не получал.
  const lost = WORLD === "lost" && random() < 0.06;
  const status = lost ? 200 : await fetch(`http://agencies:4000/${partner}`, { method: "POST", headers: { "webhook-id": id }, body: JSON.stringify({ type: "apartment.changed", apartment }), signal: AbortSignal.timeout(15_000) }).then((answer) => answer.status, () => 0);
  log(status === 200 ? "INFO" : "WARN", "send", `${id} partner=${partner} apartment=${apartment} try=${tries + 1} answer=${status || "none"} ${Math.round(performance.now() - began)}ms`);
  await pool.query(status === 200 ? "UPDATE messages SET state = 'sent', tries = tries + 1, sent_at = now() WHERE id = $1" : "UPDATE messages SET tries = tries + 1, not_before = now() + interval '1 minute' WHERE id = $1", [id]);
}
log("INFO", "start", "ready");
for (;;) {
  const folded = await pool.query("DELETE FROM messages a USING messages b WHERE a.state = 'waiting' AND b.state = 'waiting' AND a.partner = b.partner AND a.apartment = b.apartment AND a.created_at < b.created_at RETURNING a.id, b.id AS into").catch(() => ({ rows: [] }));
  for (const { id, into } of folded.rows) log("INFO", "fold", `${id} into ${into}`);
  const { rows } = await pool.query("SELECT * FROM messages WHERE state = 'waiting' AND not_before <= now() ORDER BY created_at LIMIT 60").catch(() => ({ rows: [] }));
  await Promise.all(rows.map(send));
  await wait(rows.length ? 100 : 700);
}
