// Собирает сервер: код практикума от 1-1 до 1-6, поверх — файлы из app/src. Потом запускает его, как в контейнере «Ключа».
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";

const SRC = "/workspace/server/src";
for (const version of ["1-1", "1-2", "1-3", "1-4", "1-5", "1-6"]) cpSync(`/lab/versions/${version}`, SRC, { recursive: true });
cpSync("/inv/app/src", SRC, { recursive: true });
const problem = execFileSync("node", ["/app/build.mjs"], { encoding: "utf8" }).trim();
if (problem) throw new Error(problem);

// Фотографии: 400 превью и 40 снимков, которые сжатие не прошли. Что на них, никто не увидит, важен только размер.
const size = (n, from, to) => Math.round(from + ((n * 7919) % 1000) / 1000 * (to - from));
if (!existsSync("/photos/p399.webp")) {
  for (let n = 0; n < 400; n += 1) writeFileSync(`/photos/p${n}.webp`, randomBytes(size(n, 8_000, 24_000)));
  for (let n = 0; n < 40; n += 1) writeFileSync(`/photos/o${n}.jpg`, randomBytes(size(n, 2e6, 6e6)));
}

// Адрес банка и почты сервер узнаёт один раз. Иначе искал бы его при каждом новом соединении, а поиск имени идёт через
// запасные потоки: забитые, они срывали бы ещё и брони, и дело о фотографиях стало бы делом о бронях.
const neighbors = new URL(process.env.NEIGHBORS_URL);
neighbors.hostname = (await lookup(neighbors.hostname)).address;
const env = { ...process.env, NEIGHBORS_URL: neighbors.href.replace(/\/$/, "") };
const server = spawn("node", ["--max-old-space-size=400", "--enable-source-maps", "/dist/main.js"], { stdio: "inherit", env });
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => server.kill(signal));
server.on("exit", (code, signal) => process.exit(code ?? (signal ? 143 : 1)));
