// Забирает задания из базы и отдаёт их на кухню.
import { sql, transaction } from "./lib/base.mjs";
import { ask, serve } from "./lib/http.mjs";
import { log } from "./lib/log.mjs";
import { Counter, Gauge } from "./lib/metrics.mjs";
import { startSpan } from "./lib/trace.mjs";

const KITCHEN = "http://kitchen:8080";
const delivered = new Counter({ name: "courier_delivered_total", help: "Заказы, которые взяла кухня", labelNames: ["customer"] });
const waiting = new Gauge({ name: "courier_waiting", help: "Задания, которые ещё не доставлены" });
const setAside = new Gauge({ name: "courier_set_aside", help: "Задания, которые не удалось прочесть" });

function readTicket(ticket) {
  const lines = ticket.split("\n");
  if (lines.length !== 2) throw new Error(`в задании строк: ${lines.length}, а должно быть две`);
  const [room, dish] = lines;
  if (!room || !dish) throw new Error("в задании нет апартамента или блюда");
  return { room, dish };
}

async function takeJob() {
  return transaction(async (sql) => {
    const [job] = await sql`
      select jobs.id, jobs.ticket, jobs.traceparent, orders.id as order, customer, day::text
      from jobs join orders on orders.id = jobs.order_id
      where done_at is null and failed_at is null order by jobs.id limit 1 for update of jobs skip locked`;
    if (!job) return false;

    const { id, ticket, traceparent, ...address } = job;
    let breakfast;
    try {
      breakfast = { ...address, ...readTicket(ticket) };
    } catch (error) {
      // Нечитаемое задание откладываем, чтобы оно не держало остальные.
      await sql`update jobs set failed_at = now() where id = ${id}`;
      log.error("задание отложено", { customer: job.customer, order: job.order, error: error.message });
      return true;
    }
    const span = startSpan("отвезти на кухню", traceparent);
    const { status, error } = await ask(`${KITCHEN}/breakfasts`, { method: "POST", body: breakfast, span });
    if (status === 201) {
      await sql`update jobs set done_at = now() where id = ${id}`;
      delivered.inc({ customer: job.customer });
      log.info("кухня взяла заказ", { customer: job.customer, order: job.order, trace_id: span.traceId });
    } else {
      span.fail(error ?? `ответ ${status}`);
      log.error("кухня не взяла заказ", { customer: job.customer, order: job.order, error: error ?? status, trace_id: span.traceId });
    }
    span.end();
    return status === 201;
  });
}

async function work() {
  for (;;) {
    const took = await takeJob().catch((error) => log.error(error.message));
    const [now] = await sql`
      select count(*) filter (where failed_at is null) as waiting, count(failed_at) as aside
      from jobs where done_at is null`.catch(() => []);
    if (now) {
      waiting.set({}, now.waiting);
      setAside.set({}, now.aside);
    }
    if (!took) await new Promise((done) => setTimeout(done, 300));
  }
}

serve({});
work();
