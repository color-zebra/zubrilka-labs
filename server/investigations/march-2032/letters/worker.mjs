// Исполнитель писем: берёт задание на время, просит почтовый сервис отправить письмо и отмечает задание сделанным.
// Очередей две, и у каждой своя скорость: срочная — три письма в секунду, общая — шесть.
import { database, dice, logger, wait } from "../common.mjs";

const WORLD = process.env.WORLD;
const NAME = process.env.HOSTNAME;
const log = logger(NAME);
const pool = database();
const { random } = dice(Math.round(Date.now() / 1000) + 2);
const MAX_TRIES = WORLD === "gave-up" ? 3 : 8;
const SUBJECTS = {
  "host-booked": ({ booking }) => `Новая бронь №${booking}`,
  "guest-booked": ({ booking }) => `Вы забронировали, бронь №${booking}`,
  "host-tomorrow": ({ booking }) => `Завтра к вам заезжают, бронь №${booking}`,
  "guest-tomorrow": ({ booking }) => `Завтра вы заезжаете, бронь №${booking}`,
  message: ({ booking }) => `Вам написали по брони №${booking}`,
  cancelled: ({ booking }) => `Бронь №${booking} отменена`,
};
const TAKE = `UPDATE jobs SET take_no = take_no + 1, taken_until = now() + interval '30 seconds'
  WHERE id = ANY(ARRAY(SELECT id FROM jobs WHERE lane = $1 AND state = 'waiting' AND (taken_until IS NULL OR taken_until < now()) AND not_before <= now()
                       ORDER BY tries, id LIMIT 1 FOR UPDATE SKIP LOCKED))
  RETURNING id, kind, payload, tries, take_no`;

async function send(job) {
  const began = performance.now();
  const answer = await fetch("http://stary:8080/messages", { method: "POST", body: JSON.stringify({ to: job.payload.to, subject: SUBJECTS[job.kind](job.payload) }), signal: AbortSignal.timeout(10_000) });
  const body = await answer.json();
  if (!answer.ok) throw new Error(`stary ${answer.status} ${body.error}`);
  return `answer=${answer.status} ${body.status} msg=${body.id} ${Math.round(performance.now() - began)}ms`;
}

async function step(lane) {
  const { rows: [job] } = await pool.query(TAKE, [lane]);
  if (!job) return false;
  const about = `job=${job.id} ${lane} ${job.kind} to=${job.payload.to} try=${job.tries + 1}`;
  try {
    log("INFO", "mail", `${about} ${await send(job)}`);
    await pool.query("UPDATE jobs SET state = 'done', done_at = now() WHERE id = $1 AND take_no = $2", [job.id, job.take_no]);
    log("INFO", "job", `job=${job.id} done`);
  } catch (error) {
    const tries = job.tries + 1;
    const full = Math.min(2000 * 2 ** (tries - 1), 600_000);
    const pause = full / 2 + (random() * full) / 2;
    log("WARN", "mail", `${about} ${error.message}`);
    // Мир gave-up: попытки кончились, а задание отметили сделанным.
    const state = tries < MAX_TRIES ? "waiting" : WORLD === "gave-up" ? "done" : "review";
    await pool.query("UPDATE jobs SET state = $3, tries = $4, last_error = $5, taken_until = NULL, not_before = now() + make_interval(secs => $6::float8 / 1000) WHERE id = $1 AND take_no = $2", [job.id, job.take_no, state, tries, error.message, pause]);
  }
  return true;
}
log("INFO", "start", "ready");
// Мир tail: напоминания стоят в одной очереди с бронями, и срочной скорости нет ни у кого.
const LANES = WORLD === "tail" ? [["urgent", 6000], ["bulk", 6000]] : [["urgent", 333], ["bulk", 167]];
for (const [lane, gap] of LANES) (async () => {
  for (;;) {
    const began = Date.now();
    const worked = await step(lane).catch((error) => log("ERROR", "job", error.message));
    await wait(worked ? Math.max(0, began + gap - Date.now()) : 1000);
  }
})();
