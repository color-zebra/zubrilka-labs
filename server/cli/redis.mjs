// Redis: очередь BullMQ урока 3-5 и счётчики уроков 4-*. Проверка и прибор смотрят в Redis прямо, мимо посредника.
import { createConnection } from "node:net";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { table } from "./gauges.mjs";
import { REDIS, Stop } from "./world.mjs";

const NO_REDIS = "Этому уроку нужен Redis. Поднимите его: docker compose up -d --wait redis. В первый раз скачается 59 МБ.";

const answers = () => new Promise((resolve) => {
  const socket = createConnection(REDIS.port, REDIS.host);
  const end = (result) => (socket.destroy(), resolve(result));
  socket.setTimeout(2000, () => end(false)).on("connect", () => end(true)).on("error", () => end(false));
});

async function withQueue(work) {
  if (!(await answers())) throw new Stop(NO_REDIS);
  const queue = new Queue("refunds", { connection: REDIS });
  try {
    return await work(queue);
  } finally {
    await queue.close();
  }
}

export async function clean() {
  if (!(await answers())) throw new Stop(NO_REDIS);
  const redis = new Redis(REDIS);
  await redis.flushdb();
  redis.disconnect();
}

/** Состарить сделанное: будто задание закончили столько часов назад. */
export async function ageDone(id, hours) {
  const redis = new Redis(REDIS);
  await redis.zadd("bull:refunds:completed", "XX", Date.now() - hours * 3_600_000, id);
  redis.disconnect();
}

/** Всё, что есть в очереди: { id, refundId, state, attempts, error, delay }. delay — назначенная пауза, мс. */
export const queued = () => withQueue(async (queue) => {
  const jobs = await queue.getJobs();
  const rows = await Promise.all(jobs.filter(Boolean).map(async (job) => ({
    id: job.id, refundId: job.data?.refundId, state: await job.getState(), attempts: job.attemptsMade, error: job.failedReason, at: job.timestamp, delay: job.delay,
  })));
  return rows.toSorted((a, b) => a.at - b.at);
});

const STATES = { waiting: "ждёт", active: "в работе", delayed: "ждёт паузу", completed: "сделано", failed: "не вышло", prioritized: "ждёт" };

export async function showQueue() {
  const rows = await queued();
  if (rows.length === 0) return console.log("Очередь возвратов пуста.");
  table([
    ["номер", "возврат", "что с ним", "попыток", "ошибка"],
    ...rows.slice(-15).map(({ id, refundId, state, attempts, error }) => [id, refundId ?? "—", STATES[state] ?? state, attempts, (error ?? "").slice(0, 60)]),
  ]);
  if (rows.length > 15) console.log(`  …и ещё ${rows.length - 15}`);
}
