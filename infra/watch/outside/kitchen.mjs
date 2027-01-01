// Кухни отелей и гости: они не у нас. Гости понемногу открывают меню, кухни берут завтраки и помнят, что взяли.
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { ask, serve } from "../healthy/lib/http.mjs";

process.env.PROGRAM = "kitchen";
const BOOK = "/tmp/breakfasts.jsonl";
let breakfasts = existsSync(BOOK) ? readFileSync(BOOK, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
let walking = true;
let blinks = 0; // столько раз подряд ответит отказом
let slow = 40; // обычный ответ кухни, мс
let refusing = false; // каждый завтрак берёт со второго раза
let refused = new Set();
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function places() {
  await sleep(slow);
  if (blinks > 0) { blinks -= 1; return { status: 503, json: { error: "кухня моргнула" } }; }
  return { json: { left: 100 } };
}
async function breakfast({ body, span }) {
  if (!body.room || !body.dish) return { status: 400, json: { error: "не понять, что и куда везти" } };
  span.set({ order: body.order });
  if (refusing && !refused.has(body.order)) { refused.add(body.order); return { status: 503, json: { error: "кухня занята" } }; }
  breakfasts.push(body);
  appendFileSync(BOOK, `${JSON.stringify(body)}\n`);
  // Завтрак уже записан, а ответ ещё в пути.
  if (slow > 40) await sleep(slow);
  return { status: 201, json: {} };
}
serve({ "GET /places/:customer": places, "POST /breakfasts": breakfast });

// Дверь для проверок.
http.createServer(async (request, response) => {
  let text = "";
  for await (const chunk of request) text += chunk;
  if (request.url === "/guests") walking = JSON.parse(text);
  if (request.url === "/blink") blinks = JSON.parse(text);
  if (request.url === "/slow") slow = JSON.parse(text);
  if (request.url === "/refuse") { refusing = JSON.parse(text); refused = new Set(); }
  if (request.url === "/book") { breakfasts = JSON.parse(text); writeFileSync(BOOK, `${breakfasts.map((row) => JSON.stringify(row)).join("\n")}\n`); }
  if (request.url === "/forget") { breakfasts = []; rmSync(BOOK, { force: true }); }
  response.end(JSON.stringify(request.url === "/breakfasts" ? breakfasts : {}));
}).listen(9999);

// Старый адрес кухни: соединение принимают, но отвечать там уже некому.
net.createServer((socket) => socket.on("error", () => {})).listen(8081);

// Гости: у «Гавани» их много, у «Маяка» — один раз в двадцать секунд.
const every = (ms, customer) => setInterval(() => { if (walking) ask(`http://shop:8080/${customer}/?room=${100 + Math.floor(Math.random() * 400)}`); }, ms);
every(130, "gavan");
every(500, "topol");
every(20_000, "mayak");
