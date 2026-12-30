// Держит сервер ученика запущенным: код или правила изменились — запускает заново.
// За папкой следим сами, раз в полсекунды: на Windows и Mac о правках в подключённой папке контейнеру не сообщают.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";

const SERVER = "/workspace/server";
const MAIN = `${SERVER}/src/main.ts`;

function fingerprint() {
  if (!existsSync(MAIN)) return null;
  const hash = createHash("sha1");
  for (const name of readdirSync(SERVER, { recursive: true }).sort()) {
    const path = `${SERVER}/${name}`;
    if (statSync(path).isFile()) hash.update(name).update(readFileSync(path));
  }
  return hash.digest("hex");
}

let child = null;
let last;
function run(now) {
  if (child) {
    child.removeAllListeners("exit");
    child.kill("SIGKILL");
  }
  child = null;
  last = now;
  if (!now) return console.log("Кода сервера ещё нет. Откройте урок: docker compose run --rm lab start 1-1");
  console.log("— запускаю сервер с сохранённым кодом —");
  child = spawn("node", [MAIN], { stdio: "inherit" });
  child.on("exit", (code) => {
    child = null;
    console.log(`Сервер остановился, код выхода ${code}. Исправьте код и сохраните файл — он запустится сам.`);
  });
}

function look() {
  let now = last;
  // Файл могли удалить или дописывать ровно сейчас: посмотрим через полсекунды.
  try {
    now = fingerprint();
  } catch {}
  if (now !== last || last === undefined) run(now);
}
look();
setInterval(look, 500);
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => (child?.kill("SIGKILL"), process.exit(0)));
