// Обработчик видео: берёт из очереди ролик хозяина и пересчитывает его для сайта, по одному. Каждые десять секунд отмечается в очереди.
import { COPY, database, say, serve, sleep, work } from "./common.mjs";

// Миры: тот же симптом по другой причине. В настоящем (real) ни один из них не включён.
const WORLD = process.env.WORLD ?? "real";
const db = database(2);
serve({ handle: (request, response) => response.writeHead(404).end() });
say("старт");
let current = null;
let stopping = false;
process.on("SIGTERM", () => {
  stopping = true;
  if (!current) { say("получен SIGTERM, выхожу"); process.exit(0); }
  say(`получен SIGTERM, доделываю видео ${current.id}`);
});

const TAKE = `UPDATE video_jobs SET owner = $1, seen_at = now(), attempts = attempts + 1
  WHERE id = (SELECT id FROM video_waiting ORDER BY id LIMIT 1) AND (owner IS NULL OR seen_at < now() - interval '60 seconds') RETURNING *`;
while (!stopping) {
  const { rows: [job] } = await db.query(TAKE, [COPY]);
  if (!job) { await sleep(2000); continue; }
  current = job;
  await db.query("INSERT INTO video_attempts (job_id, attempt, copy) VALUES ($1, $2, $3)", [job.id, job.attempts, COPY]);
  const minutes = `${Math.floor(job.seconds / 60)}:${String(job.seconds % 60).padStart(2, "0")}`;
  say(`беру видео ${job.id}: ${job.megabytes} МБ, ${minutes}`);
  // Раскрытые кадры лежат в памяти, пока ролик не готов.
  const frames = Buffer.alloc(160 * 1024 * 1024 + Math.round(Math.random() * 3e7), 1);
  const more = [];
  let percent = 0;
  let dropped = false;
  const from = Date.now();
  const mark = () => db.query("WITH a AS (UPDATE video_attempts SET seen_at = now(), percent = $3 WHERE job_id = $1 AND attempt = $2) UPDATE video_jobs SET seen_at = now() WHERE id = $1", [job.id, job.attempts, percent]);
  const marks = setInterval(() => mark().catch((error) => say(`ERROR ${error.message}`)), 10_000);
  // Секунда ролика — полторы секунды работы; процессор занят четверть этого времени.
  for (let second = 0; second < job.seconds; second += 1) {
    for (let part = 0; part < 5; part += 1) { work(70); await sleep(230); }
    frames[second] = second;
    if (WORLD === "memory" && second % 5 === 0) more.push(Buffer.alloc(20 * 1024 * 1024, 1));
    if (WORLD === "liveness" && second > 60) work(200_000);
    if (WORLD === "deadline" && Date.now() - from > 330_000) { dropped = true; break; }
    if (WORLD === "bad-frame" && job.seconds > 200 && second === Math.round(job.seconds * 0.4)) throw new Error(`frame ${second * 25}: unexpected end of data`);
    const now = Math.floor(((second + 1) / job.seconds) * 100);
    if (Math.floor(now / 10) > Math.floor(percent / 10)) say(`видео ${job.id}: готово ${Math.floor(now / 10) * 10}%`);
    percent = now;
  }
  clearInterval(marks);
  await mark();
  current = null;
  if (dropped) {
    await db.query("UPDATE video_jobs SET owner = NULL WHERE id = $1", [job.id]);
    say(`видео ${job.id}: вышло время на задание, 330 с`);
    continue;
  }
  await db.query("UPDATE video_jobs SET done_at = now() WHERE id = $1", [job.id]);
  say(`видео ${job.id} готово`);
}
say("выхожу");
process.exit(0);
