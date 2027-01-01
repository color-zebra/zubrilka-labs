// Общее для всех программ «Экскурсий»: веб-сервер, журнал, проверки и вход для лаборатории.
import http from "node:http";

export const { VERSION, HOSTNAME } = process.env;
export const say = (text) => console.log(text);

/** Настройка обязательна: нет её — программа не знает, как работать дальше, и выходит. */
export function setting(name) {
  const value = process.env[name];
  if (value !== undefined && value !== "") return value;
  console.error(`Нет настройки ${name}, работать не могу`);
  process.exit(1);
}

export const readBody = async (request) => {
  let text = "";
  for await (const part of request) text += part;
  return text ? JSON.parse(text) : {};
};

/** Занять процессор на столько-то миллисекунд работы: на любом компьютере одинаково по счёту Kubernetes. */
export function work(ms) {
  const from = process.cpuUsage();
  for (;;) {
    for (let i = 0; i < 2e4; i += 1) Math.sqrt(i);
    const { user, system } = process.cpuUsage(from);
    if ((user + system) / 1000 >= ms) return;
  }
}

let hung = false;

/**
 * routes: "GET /путь" → async ({ request, url }) => { status?, type?, body }.
 * boot — сколько миллисекунд программа готовится до первого ответа. lab — команды лаборатории на порту 9090.
 */
export function serve({ name, routes, port = 8080, boot = 0, lab = {}, isReady = () => true, onStop = () => {} }) {
  say(`${name} ${VERSION}: запускаюсь`);
  // Дверь закрываем сразу, а начатое доделываем. Зависшая программа не умеет и этого: уходит как есть.
  process.on("SIGTERM", () => {
    say("меня просят остановиться, выхожу");
    const leave = () => { onStop(); process.exit(0); };
    if (hung) leave();
    server.close(leave);
    setTimeout(leave, 5000);
  });

  const answer = (response, { status = 200, type = "application/json; charset=utf-8", body = "" } = {}) => {
    const text = typeof body === "string" ? body : JSON.stringify(body);
    response.writeHead(status, { "content-type": type, "x-version": VERSION, "x-copy": HOSTNAME, "x-program": name });
    response.end(text);
  };
  const server = http.createServer(async (request, response) => {
    if (hung) return;
    const url = new URL(request.url, "http://localhost");
    if (url.pathname === "/alive") return answer(response, { body: "жив" });
    if (url.pathname === "/ready") return answer(response, isReady() ? { body: "готов" } : { status: 503, body: "ещё не готов" });
    const route = routes[`${request.method} ${url.pathname}`];
    if (!route) return answer(response, { status: 404, body: { error: `У программы ${name} нет адреса ${url.pathname}` } });
    try {
      answer(response, await route({ request, url }));
    } catch (error) {
      say(`ошибка на ${request.method} ${url.pathname}: ${error.message}`);
      answer(response, { status: 500, body: { error: error.message } });
    }
  });
  setTimeout(() => server.listen(port, () => say(`слушаю порт ${port}`)), boot);

  http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    const command = { hang: () => { hung = true; }, ...lab }[url.pathname.slice(1)];
    const result = command ? await command(url.searchParams) : { error: "нет такой команды" };
    response.writeHead(command ? 200 : 404, { "content-type": "application/json" }).end(JSON.stringify(result ?? { ok: true }));
  }).listen(9090);
}

/**
 * Копия делает эту работу по одной: на каждую уходит 40 мс, из них процессор занят три. Значит, одна копия обслужит 25 запросов в секунду
 * на любом компьютере. В очереди помещается полсотни, остальным — отказ.
 */
export function oneByOne() {
  let last = Promise.resolve();
  let waiting = 0;
  return (task = async () => {}) => {
    if (waiting >= 50) return Promise.reject(new Error("слишком много гостей, не успеваю"));
    waiting += 1;
    const turn = last.then(async () => {
      const rest = new Promise((resolve) => setTimeout(resolve, 40));
      work(3);
      const result = await task();
      await rest;
      return result;
    });
    last = turn.catch(() => {}).then(() => { waiting -= 1; });
    return turn;
  };
}
