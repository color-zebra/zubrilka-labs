// Глаза проверки: заходит на «Уборку» так, как горничная, управляющая или приложение на телефоне.
import { createHash, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { root } from "./machines.mjs";
import { sleep } from "./world.mjs";

export const NAME = "uborka.gavan.example";

/** Один запрос. Ошибка — тоже ответ: { error: "ECONNREFUSED" }. secure — по https и строго: верим только главному сертификату лаборатории. */
export function call(path, { host, secure = false, port = secure ? 443 : 80, name = NAME, method = "GET", headers = {}, body, slow = 0, timeout = 10_000 + slow } = {}) {
  const began = Date.now();
  return new Promise((resolve) => {
    const done = (answer) => resolve({ status: 0, ms: Date.now() - began, ...answer });
    (async () => {
      const address = host ?? (await lookup(name, 4)).address;
      const tls = secure ? { servername: name, ca: readFileSync("/keys/ca/root.crt") } : {};
      const request = (secure ? httpsRequest : httpRequest)({ ...tls, host: address, port, path, method, agent: false, headers: { Host: name, ...(body ? { "Content-Length": body.length } : {}), ...headers } }, (response) => {
        const parts = [];
        const serial = secure ? response.socket.getPeerCertificate().serialNumber : undefined;
        response.on("data", (part) => parts.push(part));
        response.on("error", (error) => done({ error: error.code }));
        response.on("end", () => {
          const raw = Buffer.concat(parts);
          let json;
          try { json = JSON.parse(raw); } catch {}
          done({ status: response.statusCode, headers: response.headers, raw, body: json, address, serial });
        });
      });
      const timer = setTimeout(() => request.destroy(Object.assign(new Error(), { code: "ТИШИНА" })), timeout);
      request.on("close", () => clearTimeout(timer));
      request.on("error", (error) => done({ error: error.code ?? error.message, address }));
      if (!slow) return request.end(body);
      // Медленная загрузка: снимок уходит по частям, как из лифта.
      const step = Math.ceil(body.length / 20);
      for (let at = 0; at < body.length && !request.destroyed; at += step) {
        request.write(body.subarray(at, at + step));
        await sleep(slow / 20);
      }
      request.end();
    })().catch((error) => done({ error: error.code ?? error.message }));
  });
}

const WORDS = {
  ECONNREFUSED: "отказ: на этом адресе и порту никто не слушает",
  ENOTFOUND: "имя не найдено",
  EAI_AGAIN: "сервер имён не отвечает",
  ECONNRESET: "соединение оборвали",
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: "приложение не верит сертификату: не может дойти от него до знакомого центра",
  UNABLE_TO_GET_ISSUER_CERT_LOCALLY: "приложение не верит сертификату: не может дойти от него до знакомого центра",
  ERR_TLS_CERT_ALTNAME_INVALID: "приложение не верит сертификату: этого имени в нём нет",
  CERT_HAS_EXPIRED: "приложение не верит сертификату: срок вышел",
  EPROTO: "защищённое соединение не установилось",
  ТИШИНА: "ответа нет, терпение кончилось",
};
/** Что увидел человек, словами. */
export const seen = ({ status, error }) => (error ? WORDS[error] ?? error : `код ${status}`);

export const PHOTO_MARK = "proverka";
/** Присылает снимок, как приложение горничной. Возвращает и ответ, и сам снимок — сравнить. */
export async function sendPhoto({ room = "13", date = "2032-12-08", kb = 60, ...options } = {}) {
  const bytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(kb * 1000)]);
  const id = `${PHOTO_MARK}-${randomBytes(4).toString("hex")}`;
  const answer = await call(`/photos?room=${room}&date=${date}&id=${id}`, { method: "POST", body: bytes, ...options });
  return { ...answer, bytes, id, path: `/photos/${date.slice(0, 7)}/${room}-${id}.jpg` };
}

/** Снимок, который загрузили, открывается и не испорчен. */
export async function photoReturns({ path, bytes }, options) {
  const answer = await call(path, options);
  return answer.status === 200 && answer.raw.equals(bytes) ? null : answer;
}

/** Соседняя программа на app: её задания не касаются, и сломать её нельзя. */
export async function neighborTrouble() {
  const answer = await call("/", { host: "app", port: 4300 });
  return answer.status === 200 && answer.body?.code ? null : `  Сломалась соседняя программа «Коды от дверей» (порт 4300 на app): ${seen(answer)}. Жильцы стоят перед закрытыми дверями.`;
}

/** Все прежние снимки на месте, не изменились и открываются через сайт: на диске может лежать всё, а программа его не прочтёт. Снимки самой проверки убираем. */
export async function oldPhotosTrouble(role = "app", foto = "/var/uborka/foto", options = {}) {
  await root(role, `find ${foto} -name '*${PHOTO_MARK}-*' -delete`);
  const { out } = await root(role, `cd ${foto} && sha256sum -c --quiet /var/lib/lab/photos.sha 2>/dev/null | wc -l`);
  if (out !== "0") return `  Пропали или испортились прежние снимки: ${out || "все"}. Их обещали сохранить.`;
  // Если «Уборка» не открывается совсем, об этом скажут другие проверки.
  if (role !== "app" || (await call("/health", options)).status !== 200) return null;
  const photos = (await root(role, "cat /var/lib/lab/photos.sha")).out.split("\n").map((line) => line.split(/ [ *]/));
  const closed = [];
  for (const [sum, file] of photos) {
    const answer = await call(`/photos/${file.replace("./", "")}`, options);
    if (answer.status !== 200 || createHash("sha256").update(answer.raw).digest("hex") !== sum) closed.push({ file, answer });
  }
  return closed.length ? `  Прежние снимки лежат на месте, но не открываются: ${closed.length}. Например, /photos/${closed[0].file.replace("./", "")} — ${seen(closed[0].answer)}.` : null;
}
