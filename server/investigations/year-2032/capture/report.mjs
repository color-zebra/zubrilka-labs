// Снимает дело short-report: отчёты за март и апрель, две смены ролей между ними и команды дежурного 4 мая. Ждать месяц не нужно:
// у каждого шага свои часы.   node capture/report.mjs ./out      запуск из папки year-2032
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const cwd = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(process.argv[2], "report");
mkdirSync(out, { recursive: true });
const compose = (args, { input, at, lead = 0 } = {}) =>
  execFileSync("docker", ["compose", ...args], {
    cwd, input, encoding: "utf8", maxBuffer: 1 << 30, stdio: [input ? "pipe" : "ignore", "pipe", "inherit"],
    env: { ...process.env, OUT: out, ...(at && { CLOCK_SHIFT: String(Date.parse(at) - Date.now() - lead) }) },
  });
const save = (file, text) => writeFileSync(join(out, file), text);
const psql = (text) => compose(["exec", "-T", "postgres", "psql", "-X", "-U", "postgres", "klyuch", "-c", text]);
/** Программа в отдельном контейнере. lead — сколько она поднимается: журнал должен начаться в названный миг. */
const program = (at, ...args) => compose(["run", "--rm", "-T", "recorder", "node", "/stand/app/start.mjs", ...args], { at, lead: 2500 });

// Образ у всех программ стенда один — собираем его заранее (почему — в capture.mjs).
compose(["build", "server-1"]);
compose(["down", "-v"]);
compose(["up", "-d", "--wait", "postgres", "redis"]);
compose(["exec", "-T", "postgres", "psql", "-Xq", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "klyuch"], { input: readFileSync(join(cwd, "capture/days/reports.sql"), "utf8") });

save("report-march.log", program("2032-04-01T06:00:02+03:00", "monthly-report.js"));
for (const [copy, at, person, role] of [["server-2", "2032-04-05T10:12:31+03:00", "3274", "director"], ["server-3", "2032-04-19T16:41:08+03:00", "3194", "employee"]]) {
  compose(["up", "-d", copy], { at, lead: 6000 });
  for (let i = 0; !compose(["logs", "--no-log-prefix", copy]).includes("ready, release"); i++) {
    if (i > 60) throw new Error(`${copy} не поднялась`);
    await new Promise((done) => setTimeout(done, 500));
  }
  compose(["run", "--rm", "-T", "recorder", "node", "/stand/capture/role.mjs", copy, person, role]);
  save(`${copy}.log`, compose(["logs", "--no-color", "--no-log-prefix", copy]));
}
save("report-april.log", program("2032-05-01T06:00:02+03:00", "monthly-report.js"));
save("report-again.log", program("2032-05-04T10:52:17+03:00", "monthly-report.js", "2032-04", "1"));

/** Команды дежурного 4 мая: сама команда и её вывод. */
const commands = [];
const show = (command, output) => commands.push(`${command}\n${output.trimEnd()}\n`);
const ask = (text) => show(`klyuch=# ${text};`, psql(text));
show("$ cat trips-1-2032-04.csv", readFileSync(join(out, "trips-1-2032-04.csv"), "utf8"));
ask("SELECT d.title, count(*) FILTER (WHERE t.status = 'approved') AS approved, count(*) FILTER (WHERE t.status = 'waiting') AS waiting, count(DISTINCT t.traveler_id) AS people FROM trips AS t JOIN departments AS d ON d.id = t.department_id WHERE t.company_id = 1 AND t.ordered_at >= '2032-04-01' AND t.ordered_at < '2032-05-01' GROUP BY d.id ORDER BY d.id");
ask("SELECT id, kind, owner_id, send_to, created_at::date FROM report_schedules WHERE company_id = 1 ORDER BY id");
show("$ node who-sees.js 2032-04 3194 3197 3274", program("2032-05-04T11:03:00+03:00", "who-sees.js", "2032-04", "3194", "3197", "3274"));
ask("SELECT s.id, s.kind, s.owner_id, p.role, p.active FROM report_schedules AS s JOIN people AS p ON p.id = s.owner_id ORDER BY s.id");
ask("SELECT to_char(ordered_at, 'YYYY-MM') AS month, count(*) FROM trips WHERE company_id = 1 AND status = 'approved' GROUP BY 1 ORDER BY 1");
save("commands.txt", commands.join("\n"));
// Первое действие из разбора: отчёт переписали на нынешнего финансового директора и собрали апрель ещё раз.
psql("UPDATE report_schedules SET owner_id = 3274 WHERE id = 3");
save("report-fixed.log", program("2032-05-04T11:41:09+03:00", "monthly-report.js", "2032-04", "1"));
console.log(`Готово: ${out}`);
