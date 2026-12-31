// База броней. Настоящую заменяет маленькая программа: число соединений ограничено, пароль проверяется, а по команде
// лаборатории она умеет задуматься и сменить пароль.
import { readFileSync, writeFileSync } from "node:fs";
import net from "node:net";
import { readBody, say, serve } from "./common.mjs";

const LIMIT = Number(process.env.LIMIT ?? 60);
const db = { passwords: ["morskoy-briz"], bookings: [], letters: [], sleepUntil: 0, refused: 0, peak: 0 };
// Перезапуск базы не должен ничего забывать: ученик выключил компьютер на ночь и продолжает.
const FILE = "/data/base.json";
try { Object.assign(db, JSON.parse(readFileSync(FILE, "utf8"))); } catch { /* первый запуск */ }
const save = () => { const { passwords, bookings, letters } = db; writeFileSync(FILE, JSON.stringify({ passwords, bookings, letters })); };
const open = new Set();
const pause = () => new Promise((resolve) => setTimeout(resolve, Math.max(0, db.sleepUntil - Date.now())));

net.createServer((socket) => {
  const who = { name: null, socket };
  const send = (data) => socket.writable && socket.write(`${JSON.stringify(data)}\n`);
  socket.on("error", () => {});
  socket.on("close", () => open.delete(who));
  if (open.size >= LIMIT) {
    db.refused += 1;
    send({ error: "соединений больше нет" });
    return socket.end();
  }
  open.add(who);
  db.peak = Math.max(db.peak, open.size);
  let rest = "";
  let queue = Promise.resolve();
  socket.setEncoding("utf8").on("data", (chunk) => {
    const lines = (rest + chunk).split("\n");
    rest = lines.pop();
    for (const line of lines) queue = queue.then(() => handle(JSON.parse(line)));
  });
  async function handle({ id, op, ...data }) {
    await pause();
    if (op === "login") {
      if (!db.passwords.includes(data.password)) {
        send({ id, error: "пароль не подходит" });
        return socket.end();
      }
      who.name = data.name;
      return send({ id, ok: true });
    }
    if (!who.name) return send({ id, error: "сначала войдите" });
    if (op === "ping") return send({ id, ok: true });
    if (op === "book") {
      const booking = { number: db.bookings.length + 1, walk: data.walk, guest: data.guest, reminded: false };
      db.bookings.push(booking);
      save();
      return send({ id, ok: true, booking });
    }
    if (op === "list") return send({ id, ok: true, bookings: db.bookings });
    if (op === "remind") {
      const waiting = db.bookings.filter((booking) => !booking.reminded);
      waiting.forEach((booking) => { booking.reminded = true; });
      if (waiting.length > 0) save();
      return send({ id, ok: true, bookings: waiting });
    }
    return send({ id, error: `не знаю команды ${op}` });
  }
}).listen(5432, () => say("принимаю соединения на порту 5432"));

serve({
  name: "base",
  // Заодно — внешняя служба, которая рассылает сообщения на телефоны: она тоже стоит не у нас.
  routes: { "POST /messages": async ({ request }) => { db.letters.push(await readBody(request)); save(); return { body: { ok: true } }; } },
  lab: {
    state: () => ({ bookings: db.bookings, letters: db.letters, refused: db.refused, peak: db.peak, now: [...open].map(({ name }) => name) }),
    sleep: (query) => { db.sleepUntil = Date.now() + Number(query.get("ms")); },
    // Сменить пароли и закрыть все соединения: дальше войдёт только тот, кто знает новый.
    passwords: (query) => { db.passwords = query.getAll("is"); save(); open.forEach(({ socket }) => socket.destroy()); },
    clear: () => { Object.assign(db, { passwords: ["morskoy-briz"], bookings: [], letters: [], sleepUntil: 0, refused: 0, peak: 0 }); save(); },
    forget: () => { Object.assign(db, { refused: 0, peak: open.size }); },
  },
});
