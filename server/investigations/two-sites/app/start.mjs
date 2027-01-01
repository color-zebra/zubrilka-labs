// Собирает сервер выпуска RELEASE и запускает его. Выпуски до 2097-го отличаются файлами из release-2089, с 2176-го —
// из release-2176. С 2181-го готовых страниц снова нет, а с 2331-го добавлены файлы из release-2331.
import { execFileSync, spawn } from "node:child_process";
import { cpSync } from "node:fs";

const SRC = "/workspace/server/src";
cpSync("/stand/app/src", SRC, { recursive: true });
if (Number(process.env.RELEASE) < 2097) cpSync("/stand/app/release-2089", SRC, { recursive: true });
if (Number(process.env.RELEASE) >= 2176 && Number(process.env.RELEASE) < 2181) cpSync("/stand/app/release-2176", SRC, { recursive: true });
if (Number(process.env.RELEASE) >= 2331) cpSync("/stand/app/release-2331", SRC, { recursive: true });
const problem = execFileSync("node", ["/app/build.mjs"], { encoding: "utf8" }).trim();
if (problem) throw new Error(problem);
const server = spawn("node", ["--max-old-space-size=400", "--enable-source-maps", "/dist/main.js"], { stdio: "inherit" });
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => server.kill(signal));
server.on("exit", (code, signal) => process.exit(code ?? (signal ? 143 : 1)));
