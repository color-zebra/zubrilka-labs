// Хранилище урока 5-5 глазами проверки и команды lab photos. Обращения к S3 — те же, что у сервера ученика: они готовые, и чинить их не просят.
import { request } from "node:http";
import { query } from "./db.mjs";
import { STORAGE, Stop } from "./world.mjs";

process.env.STORAGE_URL = STORAGE;
const { sign } = await import("../versions/5-5/src/storage/sign.ts");
export const { storage } = await import("../versions/5-5/src/storage/storage.ts");

const CORS = `<CORSConfiguration><CORSRule><AllowedOrigin>http://localhost:54400</AllowedOrigin><AllowedMethod>PUT</AllowedMethod><AllowedMethod>GET</AllowedMethod><AllowedHeader>*</AllowedHeader></CORSRule></CORSConfiguration>`;

/** Положить файл мимо сервера. */
export async function putFile(key, bytes, type = "image/jpeg") {
  const headers = { "content-type": type };
  const response = await fetch(sign("PUT", STORAGE, `/photos/${key}`, 60, { headers }), { method: "PUT", headers, body: bytes });
  if (!response.ok) throw new Error(`Хранилище ответило ${response.status}: ${await response.text()}`);
}

/** Пустое хранилище, в которое разрешено загружать со страницы «Ключа». */
export async function cleanStorage() {
  const files = await storage.list().catch(() => {
    throw new Stop("Хранилище файлов не отвечает. Поднимите его: docker compose --profile outside up -d --wait");
  });
  await Promise.all(files.map(({ key }) => storage.remove(key)));
  const response = await fetch(sign("PUT", STORAGE, "/photos", 60, { params: { cors: "" } }), { method: "PUT", body: CORS });
  if (!response.ok) throw new Error(`Хранилище не приняло CORS: ${response.status} ${await response.text()}`);
}

/** Урок 5-5 начинается не с пустого места: чужой уборке есть что найти и есть что испортить. */
export async function seedStorage() {
  const picture = Buffer.concat([Buffer.from("ffd8ffe000104a46", "hex"), Buffer.from("старая кухня")]);
  await putFile("flats/9/old-kitchen", picture);
  await putFile("inspections/7/bedroom", picture);
  await query("INSERT INTO inspection_photos (booking_id, key) VALUES (7, 'inspections/7/bedroom') ON CONFLICT DO NOTHING");
}

/**
 * Загрузить по ссылке, как это сделал бы браузер хозяина. Ссылка ведёт на localhost, а отсюда хранилище зовут по имени, поэтому
 * идём по имени, но с прежним заголовком Host: он вошёл в подпись. Возвращает код ответа, 0 — соединение оборвалось.
 */
export const upload = (link, bytes, type = "image/jpeg") => new Promise((resolve) => {
  const url = new URL(link);
  const { hostname, port } = new URL(STORAGE);
  const asked = request({ hostname, port, method: "PUT", path: url.pathname + url.search, headers: { host: url.host, "content-type": type, "content-length": bytes.length } }, (response) => {
    response.resume();
    response.on("end", () => resolve(response.statusCode));
  });
  asked.on("error", () => resolve(0));
  asked.end(bytes);
});
