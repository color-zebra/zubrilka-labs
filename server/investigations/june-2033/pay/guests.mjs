// Гости: бронируют, идут платить, передумывают и возвращаются. Одна из них — гостья из жалобы, её действия записаны по минутам.
import { appendFileSync } from "node:fs";
import { dice, logger, time, wait } from "../../march-2032/common.mjs";

const scene = JSON.parse(process.env.SCENE);
const WORLD = process.env.WORLD;
const log = logger("guests");
const { random, pause } = dice(scene.seed);
const speed = scene.speed ?? 1;
const code = () => Math.floor(random() * 0xfffff).toString(16).padStart(5, "0");

async function visit({ flat, inDays, nights, then, story }) {
  const guest = code();
  const seen = (what, extra = {}) => appendFileSync("/out/guests.jsonl", `${JSON.stringify({ at: time(), guest, what, story, ...extra })}\n`);
  const ask = async (host, method, path, body) => {
    const answer = await fetch(`http://${host}${path}`, { method, redirect: "manual", headers: { "x-guest": guest }, body: body && JSON.stringify(body) });
    return { status: answer.status, ...(await answer.json()) };
  };
  const rest = (mean) => wait((mean * 0.5 + pause(mean * 0.5)) * 1000 / speed);
  const server = (...args) => ask("server:3000", ...args);
  const booking = await server("POST", "/bookings", { flat, inDays, nights });
  seen("booked", booking);
  const toPay = async () => { const { page } = await server("POST", `/bookings/${booking.id}/pay`); if (!page) return null; const payment = await ask("service:8080", "GET", page); seen("page", { page, amount: payment.amount }); return page; };
  await rest(25);
  if (then === "leave") return;
  // Передумал ещё до оплаты: ни одного платежа у брони нет.
  if (then === "early") { await server("PATCH", `/bookings/${booking.id}`, { nights: nights + 1 }); await rest(20); }
  let page = await toPay();
  await rest(35);
  if (then === "left-page") return;
  if (then === "back" || then === "more" || then === "less") {
    await server("GET", `/bookings/${booking.id}`);
    await rest(30);
    if (then !== "back") { const changed = await server("PATCH", `/bookings/${booking.id}`, { nights: then === "more" ? nights + 1 : nights - 1 }); seen("changed", changed); await rest(15); }
    // Мир old-page: платят по странице, открытой до перемены, в соседней вкладке.
    const next = await toPay();
    if (WORLD !== "old-page") page = next;
    await rest(30);
  }
  if (!page) return;
  const paid = await ask("service:8080", "POST", page);
  seen("paid", { status: paid.status, amount: paid.amount });
  // Экран «ждём ответа банка» спрашивает сервер, пока не увидит ответ или пока гость не уйдёт.
  for (let i = 0; i < 40; i++) {
    const { status } = await server("GET", `/bookings/${booking.id}`);
    if (status !== 200 && status !== "waiting") break;
    await wait(3000 / speed + pause(600));
    if (i > 8 && random() < 0.1) break;
  }
}
const HABITS = [["leave", 0.13], ["left-page", 0.06], ["early", 0.07], ["back", 0.05], ["more", 0.035], ["less", 0.02]];
function habit() {
  let left = random();
  for (const [name, share] of HABITS) if ((left -= share) < 0) return name;
  return "pay";
}
const start = (plan) => visit(plan).catch((error) => log("ERROR", "visit", error.message));
for (const [moment, plan] of scene.stories) wait(Date.parse(moment) - Date.now()).then(() => start({ ...plan, story: "complaint" }));
await wait(Date.parse(scene.from) - Date.now());
for (;;) {
  const then = habit();
  start({ flat: 1 + Math.floor(random() * 4000), inDays: 1 + Math.floor(pause(25)), nights: (then === "less" ? 2 : 1) + Math.floor(pause(2.2)), then });
  await wait(pause(scene.every * 1000));
}
