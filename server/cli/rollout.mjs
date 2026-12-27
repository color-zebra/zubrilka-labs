// Выкатка новой версии глазами людей: они ходят по сайту, а сервер в это время просят остановиться. Балансировщик ведёт себя так,
// как рассказано в уроке: раз в полсекунды спрашивает готовность и, услышав отказ, новых людей сюда не шлёт.
import { query } from "./db.mjs";
import { get, keeper, listen, post } from "./http.mjs";
import { newBooking } from "./rounds.mjs";
import { sleep } from "./world.mjs";

export async function rollout() {
  const [{ last }] = await query("SELECT max(id) AS last FROM bookings");
  const guest = await listen("/flats/20/live");
  const answers = [];
  let open = true;
  let stopping = null;
  /** Услышал ли балансировщик отказ от самого /ready. Если нет, ему просто перестали отвечать. */
  let refused = false;
  const start = Date.now();
  const balancer = (async () => {
    while (open) {
      const { status } = await get("/ready", { timeout: 1000 });
      if (status !== 200) {
        open = false;
        refused = status > 0;
      } else await sleep(500);
    }
  })();
  const people = (async () => {
    for (let n = 0; open; n += 1) {
      answers.push(post("/bookings", newBooking(Number(last) + n), { timeout: 15_000 }).then((answer) => ({ booking: true, ...answer })));
      answers.push(get(`/flats/${1 + (n % 400)}`, { timeout: 15_000 }));
      await sleep(50);
      if (!stopping && Date.now() - start > 1000) stopping = keeper("POST /stop");
      // Готовность так и не сняли, а сервер ещё отвечает: дольше ждать нечего.
      if (Date.now() - start > 14_000) open = false;
    }
  })();
  await Promise.all([balancer, people]);
  const stop = await stopping;
  const all = await Promise.all(answers);
  const bad = all.filter(({ status }) => status !== 200 && status !== 201);
  const [{ confirmed, waiting }] = await query(
    `SELECT count(*) FILTER (WHERE status = 'confirmed')::integer AS confirmed, count(*) FILTER (WHERE status = 'waiting')::integer AS waiting
     FROM bookings WHERE id > $1`, [last]);
  return {
    stop, errors: bad.length, first: bad[0] && (bad[0].status || bad[0].error), confirmed, waiting, refused,
    accepted: all.filter(({ booking, status }) => booking && status === 201).length,
    guestLeft: guest.finished,
  };
}
