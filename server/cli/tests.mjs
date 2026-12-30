// Тесты ученика. Команда test гоняет их на его же коде, а проверка урока 2-4 — на верном коде и на коде с подложенной ошибкой:
// хорош тот тест, который на верном коде зелёный, а на испорченном краснеет.
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { compile, compileFile } from "../app/compile.mjs";
import { readFiles, readVersion, SRC, TESTS } from "./code.mjs";
import { withCopy, withDb } from "./db.mjs";
import { Stop, WORK_DB } from "./world.mjs";

const AT_ONCE = 6;

/** Записывает файлы { "src/main.ts": текст } в новую папку и собирает их. */
function prepare(files) {
  const root = mkdtempSync("/tmp/tests-");
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(`${root}/from/${name}`), { recursive: true });
    writeFileSync(`${root}/from/${name}`, text);
  }
  const problem = compile(`${root}/from`, `${root}/dist`);
  writeFileSync(`${root}/dist/package.json`, '{ "type": "module" }');
  return { root, problem };
}

/** Та же сборка с другими файлами: пересобирает только их. null вместо текста — файла в этом коде нет. */
function variant(base, files) {
  const root = mkdtempSync("/tmp/tests-");
  cpSync(base, root, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    if (text === null) {
      for (const end of [".ts", ".js"]) rmSync(`${root}/dist/${name.replace(/\.ts$/, end)}`);
      continue;
    }
    writeFileSync(`${root}/from/${name}`, text);
    compileFile(`${root}/from`, `${root}/dist`, name);
  }
  return root;
}

/** Один прогон файла тестов: { tests: [{ name, ok, error }], crash }. crash — тесты не запустились вовсе. */
function run(root, file, database, only) {
  const events = `${mkdtempSync("/tmp/events-")}/out`;
  const args = [
    "--enable-source-maps", "--test-force-exit", "--test-timeout=20000", "--test-reporter=/lab/cli/reporter.mjs", `--test-reporter-destination=${events}`,
    ...(only ? [`--test-name-pattern=^${only.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&")}$`] : []), `${root}/dist/tests/${file.replace(/\.ts$/, ".js")}`,
  ];
  return new Promise((resolve) => {
    const child = spawn("node", args, { env: { ...process.env, PGDATABASE: database }, stdio: ["ignore", "ignore", "pipe"] });
    let said = "";
    child.stderr.on("data", (chunk) => (said += chunk));
    const timer = setTimeout(() => child.kill("SIGKILL"), 60_000);
    child.once("close", () => {
      clearTimeout(timer);
      const tests = existsSync(events) ? readFileSync(events, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
      // Файл не загрузился: Node сообщает об этом «тестом» с именем файла или просто падает.
      const real = tests.filter(({ name }) => !name.endsWith(".js"));
      const crash = real.length === 0 ? (said.match(/^\w*Error.*$/m)?.[0] ?? tests[0]?.error ?? null) : null;
      resolve({ tests: real, crash });
    });
  });
}

/** Прогоны по нескольку сразу, у каждого своя копия базы. */
async function runAll(jobs) {
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, jobs.length) }, async () => {
    while (next < jobs.length) {
      const i = next;
      next += 1;
      const { root, file, only, before } = jobs[i];
      results[i] = await withCopy(`${WORK_DB}_tests_${i}`, async (name) => {
        if (before) await withDb((db) => db.query(before), name);
        return run(root, file, name, only);
      });
    }
  }));
  return results;
}

const short = (text) => `${text}`.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 6).join("\n      ");
const redOnes = ({ tests }) => tests.filter(({ ok }) => !ok).map(({ name, error }) => `    «${name}»\n      ${short(error)}`).join("\n");

/** Команда ученика: его тесты на его коде. */
export async function test(wanted) {
  const files = existsSync(TESTS) ? readdirSync(TESTS).filter((name) => name.endsWith(".test.ts") && (!wanted || name.includes(wanted))) : [];
  if (files.length === 0) throw new Stop(wanted ? `В папке tests нет файла, в имени которого есть «${wanted}».` : "В папке tests нет ни одного файла *.test.ts.");
  const mine = Object.fromEntries([["src", SRC], ["tests", TESTS]].flatMap(([dir, path]) => Object.entries(readFiles(path)).map(([name, text]) => [`${dir}/${name}`, text])));
  const { root, problem } = prepare(mine);
  if (problem) throw new Stop(`Ошибка в коде: ${problem}`);
  const results = await runAll(files.map((file) => ({ root, file })));
  let red = 0;
  for (const [i, { tests, crash }] of results.entries()) {
    console.log(files[i]);
    if (crash) console.log(`  не запустился: ${crash}`);
    else if (tests.length === 0) console.log("  тестов нет");
    for (const { name, ok, error } of tests) console.log(ok ? `  зелёный  ${name}` : `  КРАСНЫЙ  ${name}\n      ${short(error)}`);
    red += crash ? 1 : tests.filter(({ ok }) => !ok).length;
  }
  console.log(red ? `\nКрасных: ${red}.` : "\nВсе зелёные. Заметят ли они ошибку, покажет check.");
  return red === 0;
}

/**
 * Проверяет тесты ученика. other — другой верный код: { файл: замена, новый текст или null, если файла в нём нет }, mistakes — [что сломано, файл, замена]; crowd — SQL, который кладёт в базу чужие
 * строки. Замечания — списком, пустой — тесты хороши.
 */
export async function judge(lesson, file, { other, mistakes, crowd }) {
  if (!existsSync(`${TESTS}/${file}`)) return [`  Нет файла tests/${file}.`];
  // Код — наш, а не ученика: ошибка всегда ложится, и тесты судят по ним самим.
  const code = Object.fromEntries(Object.entries(readVersion(lesson)).filter(([name]) => name.startsWith("src/")));
  const tests = Object.fromEntries(Object.entries(readFiles(TESTS)).map(([name, text]) => [`tests/${name}`, text]));
  const { root, problem } = prepare({ ...code, ...tests });
  if (problem) return [`  Ошибка в тесте: ${problem.replace(/^tests\//, "")}`];

  const [first] = await runAll([{ root, file }]);
  if (first.crash) return [`  Тесты не запустились: ${first.crash}`];
  if (first.tests.length === 0) return [`  В файле tests/${file} нет ни одного теста.`];
  if (first.tests.some(({ ok }) => !ok)) return [`  Код верный, а тесты красные:\n${redOnes(first)}`];

  const names = [...new Set(first.tests.filter(({ nesting }) => nesting === 0).map(({ name }) => name))];
  const otherRoot = variant(root, Object.fromEntries(Object.entries(other).map(([name, change]) => [name, typeof change === "function" ? change(code[name]) : change])));
  const calm = [
    { root, file }, { root, file }, { root: otherRoot, file },
    ...(crowd ? [{ root, file, before: crowd }] : []),
    ...(crowd && names.length > 1 ? names.map((only) => ({ root, file, only })) : []),
  ];
  const spoiled = mistakes.map(([, name, change]) => ({ root: variant(root, { [name]: change(code[name]) }), file }));
  const [again, third, different, ...rest] = await runAll([...calm, ...spoiled]);
  const bad = (result) => result.crash || result.tests.some(({ ok }) => !ok);
  if (bad(again) || bad(third)) return [`  Код верный и один и тот же, а тесты то зелёные, то красные:\n${redOnes(bad(again) ? again : third)}`];
  if (different.crash) return [`  Проверка взяла другой верный код: снаружи он ведёт себя так же, а внутри разложен иначе. Тесты на нём не запустились: ${different.crash}\n  Значит, они держатся за то, что можно менять, не ломая правила.`];
  if (bad(different)) return [`  Проверка взяла другой верный код: снаружи он ведёт себя так же, а внутри написан иначе. Тесты на нём покраснели:\n${redOnes(different)}\n  Значит, они держатся за то, что можно менять, не ломая правила.`];
  if (crowd) {
    const crowded = rest.shift();
    if (bad(crowded)) return [`  Проверка добавила в базу чужие брони, код тот же. Тесты покраснели:\n${redOnes(crowded)}\n  Они рассчитывают, что на эти даты в базе пусто. Заведите для теста свою квартиру: newFlat().`];
    for (const name of names.length > 1 ? names : []) {
      const alone = rest.shift();
      if (bad(alone)) return [`  Все вместе тесты зелёные, а этот в одиночку красный:\n${redOnes(alone)}\n  Он берёт то, что оставил ему соседний тест.`];
    }
  }
  const missed = mistakes.filter((_, i) => !bad(rest[i])).map(([what]) => what);
  if (missed.length === 0) return [];
  return [`  На верном коде тесты зелёные, и это правильно. Потом проверка по одной подложила в код ${mistakes.length} ошибок. Тесты заметили ${mistakes.length - missed.length}, а эти — нет:\n${missed.map((what) => `    - ${what}`).join("\n")}`];
}

