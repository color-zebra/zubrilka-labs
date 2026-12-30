// Телефоны горничных на ноутбуке: запустить, остановить, спросить, как у них дела.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mustRoot } from "./machines.mjs";
import { ADDRESS, LAB, Stop, until } from "./world.mjs";

const DIR = "/tmp/phones";

export function stopPhones() {
  try { process.kill(Number(readFileSync(`${DIR}/pid`, "utf8"))); } catch {}
}

export async function startPhones(name) {
  stopPhones();
  mkdirSync(DIR, { recursive: true });
  writeFileSync(`${DIR}/sent.txt`, "");
  writeFileSync(`${DIR}/state.json`, "{}");
  const photos = (await mustRoot("app", "cd /var/uborka/foto && find . -name '*.jpg'")).split("\n").map((path) => path.replace("./", "/photos/"));
  const child = spawn(process.execPath, [`${LAB}/uborka/phones.mjs`, name, DIR, ...photos], { detached: true, stdio: "ignore" });
  writeFileSync(`${DIR}/pid`, String(child.pid));
  child.unref();
  await until(() => phones().requests > 100, 10_000);
}

export function phones() {
  try { return JSON.parse(readFileSync(`${DIR}/state.json`, "utf8")); } catch { return {}; }
}
export const sentPhotos = () => readFileSync(`${DIR}/sent.txt`, "utf8").split("\n").filter(Boolean);

export function phonesAlive() {
  try { return process.kill(Number(readFileSync(`${DIR}/pid`, "utf8")), 0); } catch { return false; }
}

export function describePhones() {
  if (!phonesAlive()) throw new Stop("Телефоны не ходят. Они нужны в уроке 1-3, и запускает их lab start 1-3.");
  const { addresses, remember, requests, errors, photos, last } = phones();
  const names = Object.fromEntries(Object.entries(ADDRESS).map(([role, address]) => [address, role]));
  const where = Object.entries(addresses).map(([address, count]) => `${count} — на ${address} (${names[address] ?? "чужой адрес"})`).join(", ");
  return [
    `Куда ходят: ${where}.`,
    `Дольше всех адрес будут помнить ещё ${remember} с.`,
    `С начала урока: запросов ${requests}, ошибок ${errors}, снимков прислано ${photos}.`,
    ...(last.length > 0 ? ["Последние ошибки:", ...last.map((line) => `  ${line}`)] : []),
  ].join("\n");
}
