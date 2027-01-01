// Общее для программ «Ключа»: журнал, счёт процессора, веб-сервер с проверками.
import http from "node:http";
import pg from "pg";

export const COPY = process.env.HOSTNAME;
export const say = (text) => console.log(`${new Date().toISOString()} ${text}`);
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const database = (max) => new pg.Pool({ host: process.env.DB_HOST, user: "postgres", password: "postgres", database: "klyuch", max, application_name: process.env.PROGRAM });

/** Занять процессор на столько миллисекунд работы: по счёту Kubernetes на любом компьютере одинаково. */
export function work(ms) {
  const from = process.cpuUsage();
  for (;;) {
    for (let i = 0; i < 2e4; i += 1) Math.sqrt(i);
    const { user, system } = process.cpuUsage(from);
    if ((user + system) / 1000 >= ms) return;
  }
}

/** handle — (request, response, url); проверки /alive и /ready общие. */
export function serve({ port = 8080, isReady = () => true, handle }) {
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://x");
    if (url.pathname === "/alive") return response.end("ok");
    if (url.pathname === "/ready") return response.writeHead(isReady() ? 200 : 503).end();
    try { await handle(request, response, url); } catch (error) { say(`ERROR ${url.pathname}: ${error.message}`); if (!response.headersSent) response.writeHead(500).end(); }
  });
  server.listen(port);
  return server;
}
