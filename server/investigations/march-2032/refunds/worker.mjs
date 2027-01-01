// Исполнитель возвратов: берёт задание, получает своё время обращения к банку и просит вернуть деньги.
import { database, dice, logger, time, wait } from "../common.mjs";

const WORLD = process.env.WORLD;
const log = logger(process.env.HOSTNAME);
const pool = database();
const { random } = dice(Math.round(Date.now() / 1000) + 2);
/** Банк разрешает пять обращений в секунду, берём чуть реже. */
const GAP = 220;
/** До своего времени дольше — задание возвращается в таблицу. Вышло в пятницу, 19 марта. */
const NEAR = 2000;
const BACK = 10_000;
const MAX_TRIES = WORLD === "review" ? 3 : 10;
const TAKE = `UPDATE jobs SET take_no = take_no + 1, taken_until = now() + interval '30 seconds'
  WHERE id = ANY(ARRAY(SELECT id FROM jobs WHERE state = 'waiting' AND (taken_until IS NULL OR taken_until < now()) AND not_before <= now()
                       ORDER BY tries, id LIMIT 1 FOR UPDATE SKIP LOCKED))
  RETURNING id, kind, payload, tries, take_no`;
/** Взять талон: каждому достаётся своё время, на GAP миллисекунд позже предыдущего. */
const turn = async () => Math.max(0, Number((await pool.query(
  `UPDATE limits SET next_at = greatest(next_at, clock_timestamp()) + make_interval(secs => $1::float8 / 1000) WHERE name = 'bank'
   RETURNING extract(epoch FROM next_at - clock_timestamp()) * 1000 - $1 AS wait`, [GAP])).rows[0].wait));
/** Банк просит подождать: сдвигает всю очередь. */
const hold = (ms) => pool.query("UPDATE limits SET next_at = greatest(next_at, clock_timestamp() + make_interval(secs => $1::float8 / 1000)) WHERE name = 'bank'", [ms]);
const back = (job, ms, tries = job.tries, error = null, state = "waiting") => pool.query(
  "UPDATE jobs SET state = $5, tries = $3, last_error = coalesce($4, last_error), taken_until = NULL, not_before = now() + make_interval(secs => $6::float8 / 1000) WHERE id = $1 AND take_no = $2",
  [job.id, job.take_no, tries, error, state, ms]);

async function step() {
  const { rows: [job] } = await pool.query(TAKE);
  if (!job) return false;
  const about = `job=${job.id} refund=${job.payload.refund}`;
  const ms = WORLD === "pauses" || WORLD === "review" ? 0 : await turn();
  // Чужие миры живут без пятничной правки: исполнитель ждёт своего времени, каким бы далёким оно ни было.
  if (ms > NEAR && WORLD === "real") {
    log("INFO", "turn", `${about} turn at ${time(Date.now() + ms).slice(11, 19)}, in ${Math.round(ms / 1000)}s: too far, back for ${BACK / 1000}s`);
    await back(job, BACK);
    return true;
  }
  if (ms > 20) await wait(ms);
  const { rows: [refund] } = await pool.query("SELECT b.payment, r.amount FROM refunds r JOIN bookings b ON b.id = r.booking_id WHERE r.id = $1", [job.payload.refund]);
  const began = performance.now();
  try {
    const answer = await fetch("http://bank:8080/refunds", { method: "POST", headers: { "Idempotency-Key": `refund-${job.payload.refund}` }, body: JSON.stringify(refund), signal: AbortSignal.timeout(10_000) });
    const took = `${Math.round(performance.now() - began)}ms`;
    const after = Number(answer.headers.get("retry-after"));
    log(answer.ok ? "INFO" : "WARN", "bank", `${about} try=${job.tries + 1} answer=${answer.status}${after ? ` retry-after=${after}` : ""} ${took}`);
    if (answer.ok) {
      await pool.query("WITH r AS (UPDATE refunds SET status = 'returned' WHERE id = $3) UPDATE jobs SET state = 'done', done_at = now() WHERE id = $1 AND take_no = $2", [job.id, job.take_no, job.payload.refund]);
      return true;
    }
    if (after && WORLD !== "pauses" && WORLD !== "review") { await hold(after * 1000); await back(job, after * 1000, job.tries + 1, `bank ${answer.status}`); return true; }
    throw new Error(`bank ${answer.status}`);
  } catch (error) {
    const tries = job.tries + 1;
    const pause = Math.min(5000 * 4 ** (tries - 1), WORLD === "pauses" ? 4 * 3_600_000 : 600_000) * (0.5 + random() / 2);
    await back(job, pause, tries, error.message, tries >= MAX_TRIES ? "review" : "waiting");
  }
  return true;
}
log("INFO", "start", "ready");
for (;;) if (!(await step().catch((error) => log("ERROR", "job", error.message)))) await wait(1000);
