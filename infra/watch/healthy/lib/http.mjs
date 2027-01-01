// Веб-сервер программы и запросы к соседям.
import http from "node:http";
import { log } from "./log.mjs";
import { metricsPage } from "./metrics.mjs";
import { startSpan } from "./trace.mjs";

/**
 * serve({ "GET /menu/:customer": menu }) — по этому адресу отвечает функция menu(request).
 * В request: params и query из адреса, body, span. Ответ: { status, json } или { status, html }; status по умолчанию 200.
 * Функция упала — гость получает 500, а ошибка попадает в журнал.
 * after(request, answer) вызывается после каждого ответа, в том числе после ошибки. В request.page — имя функции, которая отвечала.
 */
export function serve(routes, { after } = {}) {
  const table = Object.entries(routes).map(([route, handler]) => {
    const [method, path] = route.split(" ");
    return { route, method, handler, pattern: new RegExp(`^${path.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`) };
  });
  http.createServer(async (incoming, response) => {
    const url = new URL(incoming.url, "http://program");
    if (url.pathname === "/metrics") return response.writeHead(200, { "content-type": "text/plain; version=0.0.4" }).end(metricsPage());
    const found = table.find(({ method, pattern }) => method === incoming.method && pattern.test(url.pathname));
    if (!found) return send(response, { status: 404, html: "Такой страницы нет. Меню открывается по адресу /gavan/, /topol/ или /mayak/.\n" });

    const span = startSpan(found.route, incoming.headers.traceparent);
    const request = { page: found.handler.name, params: {}, query: Object.fromEntries(url.searchParams), span };
    let answer;
    try {
      for (const [key, value] of Object.entries(found.pattern.exec(url.pathname).groups ?? {})) request.params[key] = decodeURIComponent(value);
      request.body = await readBody(incoming);
      answer = await found.handler(request);
    } catch (error) {
      answer = { status: 500, json: { error: error.message }, error: error.message, stack: error.stack };
    }
    if (answer.status >= 500) {
      log.error(answer.error ?? `ответ ${answer.status}`, { where: found.route, stack: answer.stack, trace_id: span.traceId });
      span.fail(answer.error ?? `ответ ${answer.status}`);
    }
    span.end();
    send(response, answer);
    after?.(request, answer);
  }).listen(Number(process.env.PORT ?? 8080));
}

/** Запрос к соседу. Не бросает ошибок: не дождались или не соединились — status 0 и error с объяснением. */
export async function ask(url, { method = "GET", body, span, wait = 1000 } = {}) {
  // Сам вопрос — тоже отрезок трассы: видно, сколько ждали соседа.
  const question = startSpan(`${method} ${new URL(url).host}`, span?.traceparent, 3);
  try {
    const response = await fetch(url, {
      method,
      headers: { "content-type": "application/json", traceparent: question.traceparent },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(wait),
    });
    const text = await response.text();
    if (response.status >= 500) question.fail(`ответ ${response.status}`);
    return { status: response.status, json: text ? JSON.parse(text) : null };
  } catch (error) {
    const problem = error.name === "TimeoutError" ? `${url} не ответил за ${wait} мс` : `${url}: ${error.cause?.code ?? error.message}`;
    question.fail(problem);
    return { status: 0, json: null, error: problem };
  } finally {
    question.end();
  }
}

function send(response, { status = 200, json, html }) {
  response.writeHead(status, { "content-type": html === undefined ? "application/json" : "text/html; charset=utf-8" });
  response.end(html ?? JSON.stringify(json));
}
async function readBody(incoming) {
  let text = "";
  for await (const chunk of incoming) text += chunk;
  if (!text) return {};
  return incoming.headers["content-type"]?.startsWith("application/json") ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text));
}
