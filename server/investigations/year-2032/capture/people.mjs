// Общее для всех дней: часы истории, случайные числа и один запрос к сайту.
import { createWriteStream } from "node:fs";
import { Agent, request } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { SCENARIOS } from "./scenarios.mjs";

export const scenario = SCENARIOS[process.argv[2]];
export const start = Number(process.argv[3]);
export const end = start + scenario.seconds * 1000;
const shift = Date.parse(scenario.from) - start;
/** «11:58» или «11:58:20» того же дня → когда это по часам машины. */
export const at = (time) => Date.parse(`${scenario.from.slice(0, 11)}${time.length === 5 ? `${time}:00` : time}+03:00`) - shift;
export const until = (moment) => sleep(Math.max(0, moment - Date.now()));
/** Время истории для записи. */
export const stamp = (moment = Date.now()) => new Date(moment + shift + 3 * 3_600_000).toISOString().replace("Z", "+03:00");

/** Случайные числа, которые с тем же seed повторяются. У каждого человека своя цепочка: чужие паузы её не сдвигают. */
export function numbersFrom(seed) {
  let state = seed;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), 1 | state);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const between = (from, to) => from + random() * (to - from);
  return { random, between, one: (list) => list[Math.floor(random() * list.length)], /** Пауза до следующего случая, если в среднем он раз в mean мс. */ gap: (mean) => -Math.log(1 - random()) * mean };
}

// Соединение на каждый запрос новое: люди приходят из разных мест.
const agent = new Agent({ keepAlive: false });
let requests;
/** Запрос от гостя с адреса address. Записывалка стоит на месте фильтра: он называет адрес гостя прокси. */
export function ask(method, path, { body, session, address = "192.0.2.10", key, kind = `${method} ${path}`, note } = {}) {
  const began = Date.now();
  requests ??= createWriteStream("/out/requests.jsonl");
  return new Promise((resolve) => {
    const text = body && JSON.stringify(body);
    const headers = {
      host: "klyuch.example", "x-forwarded-for": address,
      ...(text ? { "content-type": "application/json", "content-length": Buffer.byteLength(text) } : {}),
      ...(session ? { cookie: `session=${session}` } : {}), ...(key ? { authorization: `Bearer ${key}` } : {}),
    };
    const done = (status, data) => {
      if (began >= start && began < end) requests.write(`${JSON.stringify({ t: began - start, kind, status, ms: Date.now() - began, ...note })}\n`);
      resolve({ status, data });
    };
    const sent = request({ host: "proxy", port: 8080, path, method, agent, headers }, async (answer) => {
      const chunks = [];
      for await (const chunk of answer) chunks.push(chunk);
      const text = Buffer.concat(chunks).toString();
      const isJson = answer.headers["content-type"]?.includes("json");
      if (answer.statusCode >= 500) console.error(`${method} ${path} -> ${answer.statusCode}`);
      done(answer.statusCode, isJson ? JSON.parse(text) : null);
    });
    sent.on("error", (error) => {
      console.error(`${method} ${path}: ${error.message}`);
      done(0, null);
    });
    sent.end(text);
  });
}

export const closeRecords = () => new Promise((resolve) => requests.end(resolve));
