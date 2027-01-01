// Гости приходят независимо друг от друга. Сколько их в секунду, задаёт план: [[секунда, гостей], …], между точками поровну.
// Каждый ответ — строка: время, мс, код, копия «Календаря».   node guests.mjs <план> <куда писать> [зерно]
import { createWriteStream } from "node:fs";
import http from "node:http";
const [planText, to, seed = "1"] = process.argv.slice(2);
const plan = JSON.parse(planText);
const began = Date.now();
const rate = () => {
  const now = (Date.now() - began) / 1000;
  const i = plan.findIndex(([second]) => second > now);
  if (i < 1) return plan.at(-1)[1];
  const [[a, from], [b, till]] = [plan[i - 1], plan[i]];
  return from + ((till - from) * (now - a)) / (b - a);
};
let s = Number(seed);
const random = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
const out = createWriteStream(to, { flags: "a" });
const agent = new http.Agent({ keepAlive: true });
const until = began + plan.at(-1)[0] * 1000;
const day = () => new Date(Date.UTC(2033, 7, 20) + Math.floor(random() ** 2 * 90) * 864e5).toISOString().slice(0, 10);
let node = 0;
function visit() {
  const at = Date.now();
  const flat = 1 + Math.floor(random() ** 3 * 30000);
  const path = `/dates?flat=${flat}&day=${day()}&flex=3`;
  http.get({ host: `node-${1 + (node++ % 6)}`, port: 30080, path, agent }, (r) => r.resume().on("end", () => out.write(`${at} ${Date.now() - at} ${r.statusCode} ${r.headers["x-copy"] ?? "-"}\n`)))
    .on("error", (e) => out.write(`${at} ${Date.now() - at} 0 ${e.code}\n`));
}
(function next() {
  if (Date.now() > until) return setTimeout(() => process.exit(0), 6000);
  visit();
  setTimeout(next, (-Math.log(1 - random()) * 1000) / rate());
})();
