// Запросы к серверу ученика, к надзирателю и к чужим сервисам. Соединение каждый раз новое: так сервер видит настоящих людей,
// а не одного вежливого посетителя.
import http from "node:http";
import { NEIGHBORS, SERVER_HOST } from "./world.mjs";

const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

/**
 * Ответ сервера: { status, body, ms, headers, error }. status 0 — ответа не было: оборвали или вышел срок.
 * Тело — объект, если это JSON; raw: true — буфер. signal — уйти, не дождавшись.
 */
export function ask(method, path, { body, timeout = 5000, raw = false, signal, headers = {}, port = 3000 } = {}) {
  const began = performance.now();
  const passed = () => Math.round(performance.now() - began);
  return new Promise((resolve) => {
    const data = body === undefined ? undefined : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    const fail = (error) => resolve({ status: 0, body: null, ms: passed(), error: error.code ?? error.message });
    const request = http.request(
      {
        host: SERVER_HOST, port, method, agent: false, signal,
        // Русские буквы в адресе браузер кодирует сам, а Node отказывается.
        path: path.replace(/[^\x20-\x7e]+/g, encodeURIComponent),
        headers: { ...(data && { "content-type": "application/json", "content-length": data.length }), ...headers },
      },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("error", fail);
        response.on("end", () => {
          const all = Buffer.concat(chunks);
          resolve({ status: response.statusCode, headers: response.headers, ms: passed(), body: raw ? all : parse(all.toString("utf8")) });
        });
      },
    );
    request.on("error", fail);
    request.setTimeout(0);
    const timer = setTimeout(() => request.destroy(new Error("вышел срок")), timeout);
    request.on("close", () => clearTimeout(timer));
    request.end(data);
  });
}

export const get = (path, options) => ask("GET", path, options);
export const post = (path, body, options) => ask("POST", path, { ...options, body });

/** Надзиратель: null — он не отвечает, значит, служба не поднята. */
export async function keeper(action, timeout = 30_000) {
  const [method, path] = action.split(" ");
  const { status, body } = await ask(method, path, { port: 3001, timeout });
  return status === 200 ? body : null;
}

export async function neighbors(what, body, headers) {
  const response = await fetch(`${NEIGHBORS}/${what}`, body && { method: "POST", headers, body: JSON.stringify(body) });
  return response.json();
}

export const setNeighbor = (service, settings) => neighbors("mode", { service, ...settings });

/** Открывает соединение, по которому сервер шлёт новости, и собирает их. Готово, когда пришёл первый кусок. */
export function listen(path, port = 3000) {
  return new Promise((resolve, reject) => {
    const guest = { news: [], closed: false, finished: false };
    const request = http.get({ host: SERVER_HOST, port, path, agent: false }, (response) => {
      response.setEncoding("utf8");
      response.once("data", () => resolve(guest));
      response.on("data", (text) => guest.news.push(...text.split("\n").filter((line) => line.startsWith("data: ")).map((line) => line.slice(6))));
      response.on("error", () => {});
      response.on("close", () => Object.assign(guest, { closed: true, finished: response.complete }));
    });
    guest.leave = () => request.destroy();
    request.on("error", (error) => reject(error));
    setTimeout(() => reject(new Error("соединение не открылось за 5 секунд")), 5000).unref();
  });
}

/**
 * Скачивание, которым можно управлять: получил первый кусок и замер. finish() — дочитать, leave() — закрыть вкладку.
 * В итоге — { status, body, complete }: complete говорит, дошёл ли ответ до честного конца.
 */
export function download(path) {
  return new Promise((resolve, reject) => {
    const request = http.get({ host: SERVER_HOST, port: 3000, path, agent: false }, (response) => {
      const chunks = [];
      const over = new Promise((done) => {
        response.on("close", () => done({ status: response.statusCode, body: Buffer.concat(chunks), complete: response.complete }));
      });
      response.on("error", () => {});
      response.on("data", (chunk) => chunks.push(chunk));
      const ready = () =>
        resolve({
          status: response.statusCode,
          finish: () => (response.resume(), over),
          leave: () => request.destroy(),
        });
      response.once("data", () => (response.pause(), ready()));
      response.once("end", ready);
    });
    request.on("error", reject);
    request.setTimeout(30_000, () => request.destroy(new Error("ответа нет 30 секунд")));
  });
}

/** Загрузка файла по кускам: write(байты), end(), leave(). answer — { status } или { status: 0 }, если соединение оборвали. */
export function upload(path, length) {
  const request = http.request({
    host: SERVER_HOST, port: 3000, method: "PUT", path, agent: false,
    headers: { "content-type": "image/jpeg", ...(length && { "content-length": length }) },
  });
  const answer = new Promise((resolve) => {
    request.on("response", (response) => {
      response.resume();
      resolve({ status: response.statusCode });
    });
    request.on("error", (error) => resolve({ status: 0, error: error.code ?? error.message }));
  });
  return {
    answer,
    write: (chunk) => new Promise((resolve) => request.write(chunk, () => resolve())),
    end: () => request.end(),
    leave: () => request.destroy(),
  };
}
