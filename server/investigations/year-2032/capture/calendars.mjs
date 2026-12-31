// Снимает дело nobody-comes: чтение чужих календарей с 2 по 24 августа и команды дежурного. Ждать три недели не нужно: у каждого часа свои часы.
//   node capture/calendars.mjs ./out      запуск из папки year-2032
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const cwd = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(process.argv[2], "calendars");
mkdirSync(join(out, "cert"), { recursive: true });
const compose = (args, { input, shift = 0 } = {}) =>
  execFileSync("docker", ["compose", ...args], {
    cwd, input, encoding: "utf8", maxBuffer: 1 << 30, stdio: [input ? "pipe" : "ignore", "pipe", "inherit"], env: { ...process.env, OUT: out, CLOCK_SHIFT: String(shift) },
  });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const save = (file, text) => writeFileSync(join(out, file), text);
const psql = (text, ...flags) => compose(["exec", "-T", "postgres", "psql", "-X", ...flags, "-U", "postgres", "klyuch", "-c", text]);
const program = (shift, ...args) => compose(["run", "--rm", "-T", "recorder", "node", "/stand/app/start.mjs", ...args], { shift });

/** Ставит часы так, чтобы программы поднялись к названному мигу, и запускает их по очереди. at — московское время. */
let shift = 0;
async function moment(at, programs, { fresh = true } = {}) {
  if (fresh) {
    shift = Date.parse(`${at}+03:00`) - Date.now() - 16_000;
    compose(["up", "-d", "--force-recreate", "reader", "sites"], { shift });
    for (let i = 0; !compose(["logs", "--no-log-prefix", "reader"], { shift }).includes("ready"); i++) {
      if (i > 60) throw new Error("reader не поднялся");
      await wait(300);
    }
  }
  const left = Date.parse(`${at}+03:00`) - (Date.now() + shift) - 2600;
  if (left < 0) console.error(`${at}: опоздали на ${-left} мс`);
  await wait(Math.max(0, left));
  for (const [file, ...args] of programs) appendFileSync(join(out, file), program(shift, ...args));
  if (fresh) appendFileSync(join(out, "reader.log"), compose(["logs", "--no-color", "--no-log-prefix", "reader"], { shift }).split("\n").filter((line) => line.includes("[fetch]")).join("\n") + "\n");
}

for (const file of ["reader.log", "calendars.log", "unpaid.log"]) save(file, "");
// Образ у всех программ стенда один — собираем его заранее (почему — в capture.mjs).
compose(["build", "server-1"]);
compose(["down", "-v"]);
compose(["up", "-d", "--wait", "postgres", "redis"]);
const cert = compose(["exec", "-T", "postgres", "openssl", "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "3650",
  "-keyout", "-", "-out", "-", "-subj", "/CN=stand", "-addext", `subjectAltName=${["bereg", "nochleg", "domosed", "files.domosed", "tihiy-dom", "cal.tihiy-dom"].map((name) => `DNS:${name}.example`).join(",")}`]);
save("cert/key.pem", cert.match(/-----BEGIN PRIVATE KEY[\s\S]+?END PRIVATE KEY-----\n/)[0]);
save("cert/cert.pem", cert.match(/-----BEGIN CERTIFICATE[\s\S]+?END CERTIFICATE-----\n/)[0]);
compose(["exec", "-T", "postgres", "psql", "-Xq", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "klyuch"], { input: readFileSync(join(cwd, "capture/days/calendars.sql"), "utf8") });

const hours = ["02T12", "04T21", "10T14", "13T18", "17T16", "17T17", "17T18", "17T19", "17T20", "18T12", "19T12", "20T12", "21T12", "22T12", "23T12", "24T10", "24T11", "24T12"];
for (const hour of hours) {
  const last = hour === "24T12";
  await moment(`2032-08-${hour}:00:01`, [...(last ? [["unpaid.log", "release-unpaid.js"]] : []), ["calendars.log", "read-calendars.js"]]);
  // Гости продолжают бронировать квартиры, чьи календари больше не читаются: берут то, что у нас открыто.
  if (hour === "20T12")
    psql(`WITH free AS (
        SELECT DISTINCT ON (c.flat_id) c.flat_id, day::date AS first, day::date + 1 + abs(hashint4(c.flat_id)) % 3 AS last
        FROM calendars AS c, generate_series(date '2032-08-26' + abs(hashint4(c.flat_id + 1)) % 20, date '2032-09-30', '1 day') AS day
        WHERE c.url LIKE 'https://tihiy-dom.example/%' AND c.flat_id <> 7315 AND abs(hashint4(c.flat_id + 2)) % 100 < 40
          AND NOT EXISTS (SELECT 1 FROM closed_days AS d WHERE d.flat_id = c.flat_id AND d.first_night <= day::date + 1 + abs(hashint4(c.flat_id)) % 3 AND d.last_night >= day::date)
        ORDER BY c.flat_id, day),
      placed AS (INSERT INTO bookings (flat_id, guest_id, first_night, last_night, placed_at, status)
        SELECT flat_id, 200001 + abs(hashint4(flat_id + 3)) % 6000, first, last, timestamptz '2032-08-20 12:30+03' + abs(hashint4(flat_id + 4)) % 300000 * interval '1 second', 'paid' FROM free
        WHERE last < '2032-10-01' RETURNING *)
      INSERT INTO closed_days (flat_id, first_night, last_night, closed_by, closed_at) SELECT flat_id, first_night, last_night, 'booking', placed_at FROM placed`);
}

await moment("2032-08-24T12:10:01", [["unpaid.log", "release-unpaid.js"]]);
await moment("2032-08-24T12:16:20", []);

/** Команды дежурного 24 августа: сама команда и её вывод. */
const commands = [];
const show = (command, output) => commands.push(`${command}\n${output.trimEnd()}\n`);
const ask = (text) => show(`klyuch=# ${text};`, psql(text));
ask("SELECT id, first_night, last_night, status, placed_at::timestamp(0) FROM bookings WHERE flat_id = 7315 AND placed_at > '2032-07-01' ORDER BY placed_at");
ask("SELECT first_night, last_night, closed_by, closed_at::timestamp(0) FROM closed_days WHERE flat_id = 7315 AND last_night >= '2032-08-24' ORDER BY first_night");
ask("SELECT url, read_at::timestamp(0) FROM calendars WHERE flat_id = 7315");
ask("SELECT to_char(placed_at, 'DD') AS day, count(*) AS placed, count(*) FILTER (WHERE status = 'paid') AS paid, count(*) FILTER (WHERE status = 'expired') AS released, count(*) FILTER (WHERE status = 'unpaid' AND placed_at < '2032-08-24 11:10:01+03') AS stuck, count(*) FILTER (WHERE status = 'unpaid' AND placed_at >= '2032-08-24 11:10:01+03') AS waiting, max(per_guest) AS most_by_one FROM (SELECT *, count(*) FILTER (WHERE status <> 'paid') OVER (PARTITION BY guest_id, placed_at::date) AS per_guest FROM bookings) AS b WHERE placed_at >= '2032-08-17' GROUP BY 1 ORDER BY 1");
show("$ curl -sL -D - https://tihiy-dom.example/ical/20418.ics", compose(["run", "--rm", "-T", "laptop", "curl", "-sL", "-D", "-", "https://tihiy-dom.example/ical/20418.ics"], { shift }));
show("$ node compare-calendars.js 2032-08-24", program(shift, "compare-calendars.js", "2032-08-24"));
// Первое действие из разбора: Зинаида вписала новую ссылку, календарь прочли сразу.
psql("UPDATE calendars SET url = 'https://cal.tihiy-dom.example/20418.ics' WHERE flat_id = 7315");
save("after.log", program(shift, "read-calendars.js", "7315"));
ask("SELECT first_night, last_night, closed_by, closed_at::timestamp(0) FROM closed_days WHERE flat_id = 7315 AND last_night >= '2032-08-24' ORDER BY first_night");
save("commands.txt", commands.join("\n"));
compose(["--profile", "calendars", "stop"]);
console.log(`Готово: ${out}`);
