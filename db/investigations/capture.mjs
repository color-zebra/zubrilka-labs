// Снять улики дела: собрать данные, выполнить запросы, сложить текст запроса и вывод в <дело>/raw.
//   node capture.mjs bookings-drop
//   node capture.mjs bookings-drop --world banner --out <папка>  — тот же «Ключ», но верна другая версия: проверить, что
//                                                                 улики и правда различают версии. В репозиторий не кладём.
// База живёт в своём проекте Docker; другое имя — переменная COMPOSE_PROJECT_NAME. Убрать за собой: docker compose down -v
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const ROOT = dirname(fileURLToPath(import.meta.url));
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { world: { type: "string" }, out: { type: "string" } },
});
const [name] = positionals;
if (!name) throw new Error("Какое дело снимать? node capture.mjs <папка дела>");
if (values.world && !values.out) throw new Error("Другой мир — только в свою папку: --out <папка>");
const world = values.world ?? "truth";
const out = resolve(values.out ?? join(ROOT, name, "raw"));

const docker = (args, input) =>
  execFileSync("docker", ["compose", ...args], { cwd: ROOT, input, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const CLIENT = "exec -T clickhouse clickhouse-client --user student --password student".split(" ");
/** Ширина — чтобы таблицу не порвало на части; цвета и рамка «жирным» в файле превратились бы в мусор. */
const PRETTY = ["--format", "PrettyCompactMonoBlock", "--output_format_pretty_color", "0", "--output_format_pretty_max_rows", "1000", "--output_format_pretty_row_numbers", "0", "--output_format_pretty_display_footer_column_names", "0", "--output_format_pretty_highlight_digit_groups", "0", "--output_format_pretty_single_large_number_tip_threshold", "0"];
const run = (sql, ...options) => docker([...CLIENT, "--param_world", world, ...options], sql);
const readSql = (...path) => readFileSync(join(ROOT, ...path), "utf8");

docker(["up", "-d", "--wait"]);
run("DROP DATABASE IF EXISTS klyuch SYNC; CREATE DATABASE klyuch;");
run(readSql("common.sql"));
run(readSql(name, "data.sql"), "--database", "klyuch");

mkdirSync(out, { recursive: true });
const save = (file, text) => writeFileSync(join(out, file), `${text.trimEnd()}\n`);
for (const file of readdirSync(join(ROOT, name, "queries")).sort()) {
  const query = readSql(name, "queries", file).trimEnd().replace(/;$/, "");
  const shown = run(`${query};`, "--database", "klyuch", ...PRETTY);
  const { meta, data } = JSON.parse(run(`${query};`, "--database", "klyuch", "--format", "JSONCompact", "--output_format_json_quote_64bit_integers", "0"));
  // Сначала — то, что увидел бы человек в консоли, рядом — те же строки для программы замены.
  save(file.replace(".sql", ".txt"), `${query};\n\n${shown}`);
  save(file.replace(".sql", ".json"), `[\n${[meta.map((column) => column.name), ...data].map((row) => JSON.stringify(row)).join(",\n")}\n]`);
}

// Сколько строк и какая у них сумма: перезапуск обязан дать те же.
const tables = run("SHOW TABLES", "--database", "klyuch").trim().split("\n");
const sums = tables.map((table) => run(`SELECT '${table}', count(), sum(sipHash64(*)) FROM ${table}`, "--database", "klyuch").trim());
save("about.txt", [`ClickHouse ${run("SELECT version()").trim()}`, `мир: ${world}`, "таблица, строк, контрольная сумма:", ...sums].join("\n"));
console.log(`${name}, мир ${world}: запросов ${readdirSync(join(ROOT, name, "queries")).length} → ${out}`);
