// Записывалка: разыгрывает день сценария и раз в 10 секунд спрашивает приборы копий. node record.mjs <сценарий> <начало записи, мс>
import { createWriteStream } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { closeRecords, scenario, start, until } from "./people.mjs";

const { default: play } = await import(`./days/${scenario.run}.mjs`);
const inside = (copy) => fetch(`http://server-${copy}:3001`).then((answer) => answer.json());
const out = createWriteStream("/out/numbers.jsonl");

const day = play();
await until(start);
await Promise.all([1, 2, 3, 4].map(inside));
for (let second = 10; second <= scenario.seconds; second += 10) {
  await until(start + second * 1000);
  out.write(`${JSON.stringify({ second, copies: await Promise.all([1, 2, 3, 4].map(inside)) })}\n`);
}
await day;
await sleep(2000);
await closeRecords();
process.exit(0);
