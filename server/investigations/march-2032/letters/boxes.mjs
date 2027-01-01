// Почтовые службы, где у людей ящики: pismo.example и другие. Принимают письма по SMTP, как настоящие. GET :8025/?address=… — что в ящике.
import { createServer as http } from "node:http";
import { createServer as tcp } from "node:net";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dice, hash, logger, time } from "../common.mjs";

const scene = JSON.parse(process.env.SCENE);
const WORLD = process.env.WORLD;
const log = logger("boxes");
const { random } = dice(Math.round(Date.now() / 1000));
const FILE = "/out/mailboxes.jsonl";
const KNOWN = new Set(["galina.somova@pismo.example"]);

/** Ящики, которых и правда нет: человек опечатался, когда вписывал почту. */
const typo = (address) => !KNOWN.has(address) && hash(address) % 140 === 0;
const between = ([from, to]) => Date.now() >= Date.parse(from) && Date.now() < Date.parse(to);
function answer(address) {
  const domain = address.split("@")[1];
  if (typo(address)) return "550 5.1.1 Mailbox does not exist";
  if (domain === "pismo.example") {
    // Сбой службы: живые ящики «не существуют». Отвечают так не все её машины, поэтому часть писем проходит.
    if (WORLD === "real" && between(scene.trouble) && random() < 0.7) return "550 5.1.1 Mailbox does not exist";
    if (WORLD === "refuses" && Date.now() > Date.parse(scene.trouble[0]) && random() < 0.7) return "554 5.7.1 Message refused by policy";
  }
  return random() < 0.015 ? "450 4.2.1 Mailbox busy, try again later" : "250 2.1.5 OK";
}

tcp((socket) => {
  let to, subject, data = null, rest = "";
  const say = (text) => socket.write(`${text}\r\n`);
  say("220 mx ready");
  socket.on("error", () => {});
  socket.on("data", (part) => {
    rest += part;
    for (let end; (end = rest.indexOf("\r\n")) >= 0; rest = rest.slice(end + 2)) {
      const line = rest.slice(0, end);
      if (data !== null) {
        if (line !== ".") { if (line.startsWith("Subject: ")) subject = line.slice(9); data += `${line}\n`; continue; }
        data = null;
        const folder = WORLD === "spam" && to.endsWith("pismo.example") ? "spam" : hash(to + subject) % 90 === 0 && !KNOWN.has(to) ? "spam" : "inbox";
        appendFileSync(FILE, `${JSON.stringify({ at: time(), to, subject, folder })}\n`);
        say("250 2.0.0 Accepted");
      } else if (/^(EHLO|MAIL)/.test(line)) say("250 OK");
      else if (line.startsWith("RCPT")) {
        to = /<(.+)>/.exec(line)[1];
        const text = answer(to);
        if (!text.startsWith("250")) log("INFO", "smtp", `rcpt=${to} ${text}`);
        say(text);
      } else if (line === "DATA") { data = ""; say("354 Go ahead"); }
      else if (line === "QUIT") socket.end("221 Bye\r\n");
      else say("500 Unknown");
    }
  });
}).listen(25);

http((request, response) => {
  const address = new URL(request.url, "http://x").searchParams.get("address");
  const all = existsSync(FILE) ? readFileSync(FILE, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
  response.end(`${all.filter((one) => one.to === address).map((one) => `${one.at} ${one.folder.padEnd(5)} ${one.subject}`).join("\n")}\n`);
}).listen(8025, () => log("INFO", "start", "ready"));
