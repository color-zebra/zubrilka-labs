// Что снято, коротко: ответы по адресам и приборы за отрезок. node capture/summary.mjs <папка прогона> [с] [по]
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [dir, from = 0, to = Infinity] = process.argv.slice(2);
const read = (name) => readFileSync(join(dir, name), "utf8").trim().split("\n").map((line) => JSON.parse(line));
const requests = read("requests.jsonl").filter(({ t }) => t >= from * 1000 && t < to * 1000);
const at = (sorted, share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
const row = (list) => {
  const ms = list.map((r) => r.ms).sort((a, b) => a - b);
  const bad = list.filter(({ status }) => status === 0 || status >= 500).length;
  return { запросов: list.length, "ошибок, %": Math.round((1000 * bad) / list.length) / 10, p50: at(ms, 0.5), p95: at(ms, 0.95), p99: at(ms, 0.99), max: ms.at(-1) };
};
console.table({ ВСЕ: row(requests), ...Object.fromEntries([...Map.groupBy(requests, (r) => r.kind)].sort().map(([kind, list]) => [kind, row(list)])) });
const metrics = read("metrics.jsonl").filter(({ second }) => second >= from && second <= to);
const every = Math.max(1, Math.round(metrics.length / 12));
console.table(metrics.filter((_, i) => i % every === 0).map((m, i, all) => {
  const before = all[i - 1];
  const copies = Object.entries(m).filter(([key]) => key.startsWith("server-"));
  return {
    секунда: m.second, "база, % ядра": before ? Math.round((100 * (m.db.cpuSeconds - before.db.cpuSeconds)) / (m.second - before.second)) : null,
    "заняты": copies.map(([, c]) => c?.busy).join(" "), "ждут": copies.map(([, c]) => c?.waiting).join(" "), "за замком": m.db.locked, "в транзакции": m.db.in_transaction,
    "процессор": copies.map(([, c]) => c?.cpu).join(" "), loopP99: copies.map(([, c]) => Math.round(c?.loopP99)).join(" "), rss: copies.map(([, c]) => c?.rssMb).join(" "),
  };
}));
