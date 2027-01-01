// Съёмка дела refunds-stand.
//   node capture/refunds.mjs real|smoke <куда писать> [мир]        запуск из папки march-2032
// real — понедельник, 22 марта, с 07:10 до 09:10. smoke — то же за три минуты.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { stand } from "./stand.mjs";

const at = (clock) => `2032-03-22T${clock}+03:00`;
const SCENES = {
  real: { name: "morning", from: at("07:10:00"), seconds: 7200, seed: 322, every: 21, hold: 300, trouble: [at("07:30:00"), at("08:10:00")], restart: at("08:40:00") },
  smoke: { name: "morning", from: at("07:10:00"), seconds: 120, seed: 1, every: 0.7, hold: 20, trouble: [at("07:10:20"), at("07:11:15")], restart: at("07:11:40") },
};
const [name, to, world = "real"] = process.argv.slice(2);
const scene = SCENES[name];
if (!scene || !to) throw new Error("Нужны прогон (real или smoke) и папка");
const out = resolve(to, `refunds-${name}${world === "real" ? "" : `-${world}`}`);
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/minutes.txt`, "");
const MACHINES = ["bank", "refunds-1", "cancels"];
const s = stand({ folder: "refunds", out, world });

s.clean();
await s.start(scene, MACHINES);
// Раз в минуту: сколько возвратов ждёт, сколько сделано и какое время стоит в строке с талонами.
const step = name === "real" ? 60_000 : 10_000;
const end = s.began + scene.seconds * 1000;
const restart = s.began + Date.parse(scene.restart) - Date.parse(scene.from);
for (let next = s.began; next < end; next += step) {
  await s.until(next);
  if (Math.abs(next - restart) < step / 2) s.again("refunds-1");
  appendFileSync(`${out}/minutes.txt`, s.sql("SELECT to_char(now(), 'HH24:MI:SS'), count(*) FILTER (WHERE state = 'waiting'), count(*) FILTER (WHERE state = 'done'), count(*) FILTER (WHERE state = 'review'), (SELECT to_char(next_at, 'DD.MM HH24:MI:SS') FROM limits) FROM jobs"));
}
await s.until(end - 50_000);
// Четыре взгляда на строку с талонами подряд.
const LIMITS = "SELECT name, to_char(now(), 'HH24:MI:SS') AS now, to_char(next_at, 'HH24:MI:SS') AS next_at FROM limits";
for (let i = 0; i < 4; i++) { s.save(`limits-${i + 1}.txt`, s.show(LIMITS)); if (i < 3) await new Promise((done) => setTimeout(done, 10_000)); }
await s.until(end);
s.save("waiting.txt", s.show("SELECT id, payload->>'refund' AS refund, to_char(created_at, 'HH24:MI:SS') AS created, state, tries, to_char(not_before, 'HH24:MI:SS') AS not_before, to_char(now(), 'HH24:MI:SS') AS now, coalesce(last_error, '') AS last_error FROM jobs WHERE state <> 'done' ORDER BY id"));
s.save("jobs.csv", s.sql("SELECT id, payload->>'refund', created_at, state, tries, not_before, done_at, last_error FROM jobs ORDER BY id"));
// Захар просит банк сам, с той же машины и с тем же ключом повтора: деньги не уйдут дважды.
const [payment, amount, refund] = s.sql("SELECT b.payment, r.amount, r.id FROM refunds r JOIN bookings b ON b.id = r.booking_id WHERE r.status = 'returning' ORDER BY r.id LIMIT 1").trim().split(";");
if (refund) s.save("by-hand.txt", s.run("refunds-1", `date; curl -si -X POST http://bank:8080/refunds -H 'Idempotency-Key: refund-${refund}' -d '{"payment":"${payment}","amount":${amount}}'`));
s.logs(scene.name, MACHINES);
// Проверка первого действия: вернуть время талона на «сейчас» и посмотреть, как быстро разойдётся хвост.
s.sql("UPDATE limits SET next_at = now()");
const after = [];
for (let i = 0; i < (name === "real" ? 12 : 4); i++) { after.push(s.sql("SELECT to_char(now(), 'HH24:MI:SS'), count(*) FILTER (WHERE state = 'waiting'), count(*) FILTER (WHERE state = 'done') FROM jobs")); await new Promise((done) => setTimeout(done, 10_000)); }
s.save("after-fix.txt", after.join(""));
s.clean();
console.log(`Готово: ${out}`);
