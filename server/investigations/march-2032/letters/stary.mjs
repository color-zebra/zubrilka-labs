// Почтовый сервис stary.example: «Ключ» просит его отправить письмо, он относит письмо в почтовую службу человека.
// Ведёт себя как настоящие: на просьбу сразу отвечает 202 «принято», а что с письмом стало дальше, пишет у себя событиями.
// Услышал «такого ящика нет» — заносит адрес в список и больше на него не пишет: за письма в пустоту почтовые службы наказывают.
import { createServer } from "node:http";
import { connect } from "node:net";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dice, hash, logger, readBody, time, wait } from "../common.mjs";

const WORLD = process.env.WORLD;
const scene = JSON.parse(process.env.SCENE);
const log = logger("stary");
const { random, pause } = dice(Math.round(Date.now() / 1000) + 1);
/** Дорога через интернет между сервисом и «Ключом», в одну сторону. Внутри Docker её нет. */
const road = () => wait(8 + pause(12));
const FILE = "/out/events.jsonl";
/** Письма и адреса, на которые не пишем. Память переживает перезапуск: она в журнале событий. */
const messages = new Map();
const blocked = new Map();
/** Кого сервис занёс в список раньше, за прошлые недели. */
const old = (address) => hash(`old ${address}`) % 260 === 0 && address !== "galina.somova@pismo.example";

function remember(event) {
  const message = messages.get(event.id) ?? { id: event.id, to: event.to, subject: event.subject, events: [] };
  messages.set(event.id, message);
  const { id, to, subject, ...rest } = event;
  message.events.push(rest);
  if (event.event === "bounced") blocked.set(event.to, { address: event.to, sending: false, since: event.at, reason: event.reason, message: event.id });
}
if (existsSync(FILE)) for (const line of readFileSync(FILE, "utf8").split("\n")) if (line) remember(JSON.parse(line));
const note = ({ id, to, subject }, event, extra = {}) => {
  const line = { at: time(), id, to, subject, event, ...extra };
  appendFileSync(FILE, `${JSON.stringify(line)}\n`);
  remember(line);
};

/** Разговор по SMTP. Отвечает строкой, на которой разговор кончился. */
const smtp = ({ to, subject }) => new Promise((done, fail) => {
  const socket = connect(25, "boxes");
  const steps = ["EHLO stary.example", "MAIL FROM:<bounce@stary.example>", `RCPT TO:<${to}>`, "DATA", `From: klyuch@klyuch.example\r\nTo: ${to}\r\nSubject: ${subject}\r\n\r\n.`];
  socket.setTimeout(20_000, () => socket.destroy(new Error("timeout")));
  socket.on("error", fail);
  socket.on("data", (part) => {
    const line = String(part).trim();
    if (!/^[23]/.test(line) || !steps.length) { socket.end("QUIT\r\n"); return done(line); }
    socket.write(`${steps.shift()}\r\n`);
  });
});

async function deliver(message) {
  await wait(300 + pause(900));
  for (let time = 1; ; time++) {
    if (WORLD !== "refuses" && (blocked.has(message.to) || old(message.to))) return note(message, "dropped", { reason: "recipient is on the do-not-send list" });
    const answer = await smtp(message).catch((error) => `451 ${error.message}`);
    if (answer.startsWith("2")) return note(message, "delivered", { answer });
    if (answer.startsWith("5")) return note(message, answer.startsWith("550") ? "bounced" : "refused", { reason: answer });
    note(message, "deferred", { reason: answer });
    await wait(60_000 * time + pause(20_000));
  }
}

createServer(async (request, response) => {
  const url = new URL(request.url, "http://x");
  const reply = (status, body) => response.writeHead(status, { "content-type": "application/json" }).end(`${JSON.stringify(body, null, 2)}\n`);
  const [, first, second] = url.pathname.split("/");
  if (request.method === "POST") {
    const { to, subject } = await readBody(request);
    await road();
    await wait(70 + pause(60));
    const ill = WORLD === "gave-up" && Date.now() >= Date.parse(scene.trouble[0]) && Date.now() < Date.parse(scene.trouble[1]);
    if (ill || random() < 0.004) { await road(); return reply(503, { error: "temporarily unavailable" }); }
    const message = { id: `st-${randomBytes(4).toString("hex")}`, to, subject };
    note(message, "accepted");
    road().then(() => reply(202, { id: message.id, status: "accepted" }));
    return deliver(message);
  }
  if (first === "messages") { const { id, to, subject, events } = messages.get(second) ?? {}; return id ? reply(200, { id, to, subject, events }) : reply(404, { error: "no such message" }); }
  if (first === "recipients") return reply(200, blocked.get(decodeURIComponent(second)) ?? { address: decodeURIComponent(second), sending: true });
  reply(404, { error: "not found" });
}).listen(8080, () => log("INFO", "start", "ready"));
