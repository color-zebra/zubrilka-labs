import { spawn } from "node:child_process";

export const LAB = "/usr/lib/lab";
export const TOURS = process.env.LAB_TOURS ?? "/home/duty/tours";
export const SITE = "http://tours.example";
/** Ошибка, которую показываем ученику как есть. */
export class Stop extends Error {}
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Чем проверка занята сейчас. Видит это только тот, кто запустил lab check: иначе долгое ожидание похоже на зависание. */
let aloud = false;
export const speakUp = () => { aloud = true; };
export const step = (text) => { if (aloud) console.log(`   ${text}`); };

/** Программа с аргументами: { code, out, err }. env дополняет окружение, limit — сколько секунд ждать. */
export function run(command, args, { input, env, cwd, limit = 60 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, timeout: limit * 1000, killSignal: "SIGKILL" });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.stderr.on("data", (chunk) => { err += chunk; });
    child.on("error", (error) => resolve({ code: -1, out, err: error.message }));
    child.on("close", (code) => resolve({ code: code ?? -1, out: out.trim(), err: err.trim() }));
    child.stdin.on("error", () => {});
    child.stdin.end(input ?? "");
  });
}

export const kubectl = (args, options) => run("kubectl", args, options);
export async function getJson(args) {
  const { code, out, err } = await kubectl(["get", ...args, "-o", "json"]);
  if (code !== 0) throw new Error(err || `kubectl get ${args.join(" ")} не ответил`);
  return JSON.parse(out);
}

/** Запрос глазами гостя: через вход кластера. Обрыв и молчание — тоже ответ, status 0. */
export async function visit(path, { method = "GET", body, wait = 4000 } = {}) {
  const began = Date.now();
  try {
    const response = await fetch(`${SITE}${path}`, {
      method,
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(wait),
      headers: { connection: "close" },
    });
    const text = await response.text();
    return { status: response.status, text, program: response.headers.get("x-program"), copy: response.headers.get("x-copy"), version: response.headers.get("x-version"), ms: Date.now() - began };
  } catch (error) {
    return { status: 0, text: "", ms: Date.now() - began, error: error.cause?.code ?? error.message };
  }
}
export const describe = ({ status }) => (status === 0 ? "страница не ответила" : `ошибка ${status}`);

/** Ждём, пока условие не станет истинным: сколько миллисекунд прошло, или null — не дождались. */
export async function until(condition, limit = 30_000, step = 500) {
  const began = Date.now();
  for (;;) {
    if (await condition()) return Date.now() - began;
    if (Date.now() - began > limit) return null;
    await sleep(step);
  }
}
