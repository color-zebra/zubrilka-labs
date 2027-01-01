// Кухни отелей и гости: они не у нас. Гости понемногу открывают меню, кухни берут завтраки и помнят, что взяли.
import { appendFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { ask, serve } from "../healthy/lib/http.mjs";

process.env.PROGRAM = "kitchen";
const BOOK = "/tmp/breakfasts.jsonl";
let breakfasts = existsSync(BOOK) ? readFileSync(BOOK, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
let walking = true;
let blinks = 0;

function places() {
  if (blinks > 0) { blinks -= 1; return { status: 503, json: { error: "кухня моргнула" } }; }
  return { json: { left: 100 } };
}
function breakfast({ body }) {
  breakfasts.push(body);
  appendFileSync(BOOK, `${JSON.stringify(body)}\n`);
  return { status: 201, json: {} };
}
serve({ "GET /places/:customer": places, "POST /breakfasts": breakfast });

// Дверь для проверок.
http.createServer(async (request, response) => {
  let text = "";
  for await (const chunk of request) text += chunk;
  if (request.url === "/guests") walking = JSON.parse(text);
  if (request.url === "/blink") blinks = JSON.parse(text);
  if (request.url === "/forget") { breakfasts = []; rmSync(BOOK, { force: true }); }
  response.end(JSON.stringify(request.url === "/breakfasts" ? breakfasts : {}));
}).listen(9999);

// Гости: у «Гавани» их много, у «Маяка» — один раз в двадцать секунд.
const every = (ms, customer) => setInterval(() => { if (walking) ask(`http://shop:8080/${customer}/?room=${100 + Math.floor(Math.random() * 400)}`); }, ms);
every(130, "gavan");
every(500, "topol");
every(20_000, "mayak");
