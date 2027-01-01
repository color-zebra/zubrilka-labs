// Забирает задания из базы и отдаёт их на кухню.
import { sql, transaction } from "./lib/base.mjs";
import { ask, serve } from "./lib/http.mjs";
import { log } from "./lib/log.mjs";
import { Counter, Gauge } from "./lib/metrics.mjs";
import { startSpan } from "./lib/trace.mjs";

const KITCHEN = "http://kitchen:8080";
const delivered = new Counter({ name: "courier_delivered_total", help: "Заказы, которые взяла кухня", labelNames: ["customer"] });
const waiting = new Gauge({ name: "courier_waiting", help: "Задания, которые ещё не доставлены" });

async function takeJob() {
  return transaction(async (sql) => {
    const [job] = await sql`
      select jobs.id, orders.id as order, customer, room, dish, day::text
      from jobs join orders on orders.id = jobs.order_id
      where done_at is null order by jobs.id limit 1 for update of jobs skip locked`;
    if (!job) return false;

    const { id, ...breakfast } = job;
    const span = startSpan("отвезти на кухню");
    const { status, error } = await ask(`${KITCHEN}/breakfasts`, { method: "POST", body: breakfast, span });
    if (status === 201) {
      await sql`update jobs set done_at = now() where id = ${id}`;
      delivered.inc({ customer: job.customer });
      log.info("кухня взяла заказ", { customer: job.customer, order: job.order });
    } else {
      span.fail(error ?? `ответ ${status}`);
      log.error("кухня не взяла заказ", { customer: job.customer, order: job.order, error: error ?? status });
    }
    span.end();
    return status === 201;
  });
}

async function work() {
  for (;;) {
    const took = await takeJob().catch((error) => log.error(error.message));
    const [{ count }] = await sql`select count(*) from jobs where done_at is null`.catch(() => [{}]);
    if (count !== undefined) waiting.set({}, count);
    if (!took) await new Promise((done) => setTimeout(done, 300));
  }
}

serve({});
work();
