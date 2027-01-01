// Общее для всех программ стенда: журнал, паузы, случайные числа, база и запросы по HTTP.
import { createRequire } from "node:module";

export const wait = (ms) => new Promise((done) => setTimeout(done, ms));
export const time = (at = Date.now()) => new Date(at + 3 * 3_600_000).toISOString().replace("Z", "+03:00");
export const logger = (name) => (level, part, text) => process.stdout.write(`${time()} ${name} ${level.padEnd(5)} ${`[${part}]`.padEnd(7)} ${text}\n`);
/** Случайные числа, одинаковые при каждом прогоне. */
export function dice(seed) {
  let state = seed;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return { random, pause: (mean) => -Math.log(1 - random()) * mean, pick: (list) => list[Math.floor(random() * list.length)] };
}
/** Число из строки: одна и та же строка даёт одно и то же. */
export const hash = (text) => {
  let h = 2166136261;
  for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
};
export function database() {
  const { Pool } = createRequire("/pg/")("pg");
  const pool = new Pool({ host: "postgres", user: "postgres", password: "postgres", database: "klyuch", max: 10 });
  pool.on("error", () => {});
  return pool;
}
export async function readBody(request) {
  let text = "";
  for await (const part of request) text += part;
  return text ? JSON.parse(text) : {};
}
