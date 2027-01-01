// Съёмка дела host-not-told.
//   node capture/letters.mjs real|smoke <куда писать> [мир]        запуск из папки march-2032
// real — понедельник, 15 марта, с 11:20 до 13:20, и сразу за ним вторник с 10:10 до 11:30, на той же базе. smoke — то же за пять минут.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { stand } from "./stand.mjs";

const real = [
  { name: "monday", from: "2032-03-15T11:20:00+03:00", seconds: 7200, seed: 315, every: 26, trouble: ["2032-03-15T11:40:00+03:00", "2032-03-15T12:30:00+03:00"], remind: "2032-03-15T12:00:00+03:00",
    galina: [["2032-03-15T11:26:10+03:00", "message"], ["2032-03-15T11:52:40+03:00", "message"], ["2032-03-15T12:17:05+03:00", "message"], ["2032-03-15T13:05:20+03:00", "book", 0]] },
  { name: "tuesday", night: { bookings: 1874, jobs: 9146 }, from: "2032-03-16T10:10:00+03:00", seconds: 4800, seed: 316, every: 30, trouble: ["2032-03-15T11:40:00+03:00", "2032-03-15T12:30:00+03:00"], galina: [["2032-03-16T10:47:30+03:00", "book", 9]] },
];
const SHORT = ["2032-03-15T11:20:15+03:00", "2032-03-15T11:21:05+03:00"];
const smoke = [
  { ...real[0], seconds: 100, every: 3, trouble: SHORT, remind: "2032-03-15T11:20:20+03:00", galina: [["2032-03-15T11:20:08+03:00", "message"], ["2032-03-15T11:21:20+03:00", "book", 0]] },
  { ...real[1], seconds: 40, every: 3, trouble: SHORT, galina: [["2032-03-16T10:10:12+03:00", "book", 9]] },
];
const [name, to, world = "real"] = process.argv.slice(2);
const parts = { real, smoke }[name];
if (!parts || !to) throw new Error("Нужны прогон (real или smoke) и папка");
const out = resolve(to, `letters-${name}${world === "real" ? "" : `-${world}`}`);
mkdirSync(out, { recursive: true });
for (const file of ["events.jsonl", "mailboxes.jsonl", "waiting.txt"]) writeFileSync(`${out}/${file}`, "");
const MACHINES = ["boxes", "stary", "letters-1", "shop"];
const s = stand({ folder: "letters", out, world });

s.clean();
for (const scene of parts) {
  // Ночь между сценами не снимали, но сайт в это время работал: номера броней и заданий выросли.
  for (const [table, count] of Object.entries(scene.night ?? {})) s.sql(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), (SELECT max(id) FROM ${table}) + ${count})`);
  await s.start(scene, MACHINES);
  // Раз в десять секунд: сколько писем ждёт в каждой очереди и сколько ждёт самое старое срочное.
  const end = s.began + scene.seconds * 1000;
  for (let next = s.began; next < end; next += 10_000) {
    await s.until(next);
    appendFileSync(`${out}/waiting.txt`, s.sql("SELECT to_char(now(), 'YYYY-MM-DD HH24:MI:SS'), count(*) FILTER (WHERE lane = 'urgent'), count(*) FILTER (WHERE lane = 'bulk'), coalesce(round(extract(epoch FROM now() - min(created_at) FILTER (WHERE lane = 'urgent'))), 0) FROM jobs WHERE state = 'waiting'"));
  }
  await s.until(end);
  s.logs(scene.name, MACHINES);
  if (scene === parts.at(-1)) {
    s.save("jobs-galina.txt", s.show(`SELECT id, lane, kind, payload->>'booking' AS booking, to_char(created_at, 'DD.MM HH24:MI:SS') AS created, state, tries, to_char(done_at, 'DD.MM HH24:MI:SS') AS done, coalesce(last_error, '') AS error FROM jobs WHERE payload->>'to' = 'galina.somova@pismo.example' ORDER BY id`));
    s.save("jobs.csv", s.sql("SELECT id, lane, kind, payload->>'to', payload->>'booking', created_at, state, tries, done_at, last_error FROM jobs ORDER BY id"));
    s.save("host-now.txt", s.show("SELECT id, name, email FROM hosts WHERE id = 4127"));
    s.save("mailbox.txt", s.run("shop", "curl -s 'http://boxes:8025/?address=galina.somova@pismo.example'"));
    s.save("recipient.txt", s.run("shop", "curl -s http://stary:8080/recipients/galina.somova@pismo.example"));
    const ids = s.run("letters-1", `grep -h 'galina.somova@pismo.example' /out/events.jsonl | grep '"accepted"' | sed 's/.*"id":"\\([^"]*\\)".*/\\1/'`).trim().split("\n");
    s.save("stories.txt", ids.map((id) => `$ curl -s https://stary.example/messages/${id}\n${s.run("shop", `curl -s http://stary:8080/messages/${id}`)}`).join(""));
  }
  s.stop(MACHINES);
}
s.clean();
console.log(`Готово: ${out}`);
