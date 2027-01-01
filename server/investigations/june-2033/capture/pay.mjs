// Съёмка дела paid-cancelled.
//   node capture/pay.mjs real|smoke <куда писать> [мир]        запуск из папки june-2033
// real — среда, 8 июня 2033 года, с 12:20 до 15:20. smoke — минута, где час на оплату сжат до двадцати секунд.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { stand } from "../../march-2032/capture/stand.mjs";

const at = (clock) => `2033-06-08T${clock}+03:00`;
/** Квартира 1862 стоит 4200 рублей за ночь: три ночи — 12 600, четыре — 16 800. */
const STORY = { flat: 1862, inDays: 17, nights: 3, then: "more" };
const SCENES = {
  real: { name: "day", from: at("12:20:00"), seconds: 10800, seed: 608, every: 19, stories: [[at("13:31:12"), STORY]] },
  smoke: { name: "day", from: at("12:20:00"), seconds: 70, seed: 1, every: 0.5, speed: 12, hold: 20, stories: [[at("12:20:05"), STORY]] },
};
const [name, to, world = "real"] = process.argv.slice(2);
const scene = SCENES[name];
if (!scene || !to) throw new Error("Нужны прогон (real или smoke) и папка");
const out = resolve(to, `pay-${name}${world === "real" ? "" : `-${world}`}`);
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/guests.jsonl`, "");
const MACHINES = ["service", "server", "guests"];
const s = stand({ cwd: import.meta.dirname + "/..", folder: "pay", out, world });

s.clean();
await s.start(scene, MACHINES);
s.sql("UPDATE flats SET price = 420000 WHERE id = 1862");
await s.until(s.began + scene.seconds * 1000);
s.save("cases.csv", s.sql("SELECT c.created_at, c.payment_id, p.booking_id, c.reason, c.ours, c.theirs, b.status FROM cases c JOIN payments p ON p.id = c.payment_id JOIN bookings b ON b.id = p.booking_id ORDER BY 1"));
s.save("bookings.csv", s.sql("SELECT id, guest, flat_id, nights, total, status, created_at FROM bookings ORDER BY id"));
s.save("payments.csv", s.sql("SELECT id, booking_id, amount, status, service_id, created_at, paid_at FROM payments ORDER BY created_at"));
s.save("history.csv", s.sql("SELECT booking_id, at, who, what FROM booking_history ORDER BY at"));
s.save("events.csv", s.sql("SELECT id, received_at, body->>'order', body->>'amount', body->>'status' FROM payment_events ORDER BY received_at"));
s.logs(scene.name, MACHINES);
s.clean();
console.log(`Готово: ${out}`);
