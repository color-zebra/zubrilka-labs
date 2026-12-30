// Собирает сервер и запускает его: node start.mjs [какой файл запустить, по умолчанию main.js] [что ему передать].
import { execFileSync, spawn } from "node:child_process";
import { cpSync } from "node:fs";

cpSync("/stand/app/src", "/workspace/server/src", { recursive: true });
const problem = execFileSync("node", ["/app/build.mjs"], { encoding: "utf8" }).trim();
if (problem) throw new Error(problem);
const [entry = "main.js", ...rest] = process.argv.slice(2);
const server = spawn("node", ["--max-old-space-size=400", "--enable-source-maps", `/dist/${entry}`, ...rest], { stdio: "inherit" });
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => server.kill(signal));
server.on("exit", (code, signal) => process.exit(code ?? (signal ? 143 : 1)));
