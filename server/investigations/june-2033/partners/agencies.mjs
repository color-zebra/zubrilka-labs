// Программы двенадцати агентств. Пришло сообщение — спрашивают у «Ключа» квартиру и записывают ответ себе. Один из них — Клим.
import { createServer } from "node:http";
import { writeFileSync } from "node:fs";
import { dice, logger, time, wait } from "../../march-2032/common.mjs";
import { PARTNERS } from "./names.mjs";

const scene = JSON.parse(process.env.SCENE);
const WORLD = process.env.WORLD;
const { random, pause } = dice(scene.seed + 7);
const agencies = new Map(PARTNERS.map((one) => [one.name, { ...one, flats: new Map(), seen: new Map(), log: logger(one.name) }]));
/** Дорога через интернет между «Ключом» и чужой программой, в одну сторону. Внутри Docker её нет. */
const road = () => wait(9 + pause(14));
const door = async (agency, method, path, body) => { await road(); const answer = await fetch(`http://door:8080${path}`, { method, headers: { authorization: agency.key }, body: body && JSON.stringify(body) }); await road(); return answer; };

async function refresh(agency, id, apartment) {
  const answer = await door(agency, "GET", `/v1/apartments/${apartment}`);
  const flat = await answer.json();
  agency.flats.set(apartment, { at: time(), price: flat.price, min_nights: flat.min_nights, taken: flat.taken });
  agency.log("INFO", "sync", `${id} GET /v1/apartments/${apartment} ${answer.status} price=${flat.price} min=${flat.min_nights} taken=${flat.taken.map((one) => `${one.day.slice(5)}x${one.nights}`).join(",") || "-"}`);
}
createServer(async (request, response) => {
  const agency = agencies.get(request.url.slice(1));
  let text = ""; for await (const part of request) text += part;
  const { apartment } = JSON.parse(text);
  const id = request.headers["webhook-id"];
  await road();
  await wait(5 + pause(40));
  // Изредка сервер партнёра не успевает ответить: «Ключ» повторит через минуту.
  if (random() < 0.004) return response.writeHead(503).end();
  // Программа ответила, но дойдёт ответ не сразу.
  road().then(() => response.writeHead(200).end());
  // Мир skipped: новое сообщение о той же квартире приняли за повтор прежнего.
  if (WORLD === "skipped" && Date.now() - (agency.seen.get(apartment) ?? 0) < 60_000) return agency.log("INFO", "sync", `${id} apartment=${apartment} already seen, skipped`);
  agency.seen.set(apartment, Date.now());
  agency.log("INFO", "hook", `${id} apartment.changed ${apartment}`);
  await wait(agency.slow ? 60_000 - (Date.now() % 60_000) + pause(2000) : 30 + pause(700));
  await refresh(agency, id, apartment).catch((error) => agency.log("ERROR", "sync", `${id} ${error.message}`));
}).listen(4000, () => logger("agencies")("INFO", "start", "ready"));
/** Гость Клима платит, и программа просит «Ключ» забронировать. */
for (const [moment, body] of scene.sales) wait(Date.parse(moment) - Date.now()).then(async () => {
  const agency = agencies.get("klim");
  agency.log("INFO", "sale", `order=K-20417 apartment=${body.apartment} ${body.day} nights=${body.nights} paid by guest`);
  const answer = await door(agency, "POST", "/v1/bookings", body);
  agency.log(answer.ok ? "INFO" : "WARN", "sale", `order=K-20417 POST /v1/bookings ${answer.status} ${(await answer.json()).error ?? ""}`);
});
setInterval(() => writeFileSync("/out/agencies.json", JSON.stringify(Object.fromEntries([...agencies].map(([name, { flats }]) => [name, Object.fromEntries(flats)])))), 5000);
