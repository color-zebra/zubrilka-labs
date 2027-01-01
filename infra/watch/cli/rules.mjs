// Проигрывает правила тревог на выдуманных метриках: promtool считает неделю за секунду, ждать не нужно.
import { mkdtempSync, writeFileSync } from "node:fs";
import { FOLDER } from "./folder.mjs";
import { run, Stop } from "./world.mjs";

const RULES = `${FOLDER}/rules.yml`;
const ROW = /\{((?:\w+="(?:[^"\\]|\\.)*"(?:, )?)+)\} [\d.]/g;

/** Файл на месте и читается. Ошибку отдаём словами promtool. */
export async function demandRules() {
  const { code, out, err } = await run("promtool", ["check", "rules", RULES]);
  if (code === 0) return;
  throw new Stop(`Prometheus не принял rules.yml:\n\n${`${out}\n${err}`.split("\n").filter((line) => line.trim() && !/^Checking|FAILED/.test(line)).slice(0, 5).map((line) => `  ${line.replaceAll(RULES, "rules.yml").trim()}`).join("\n")}\n`);
}

/**
 * Истории проигрываются каждая отдельно: { series: { 'up{job="shop"}': [1, 1, 0] }, minutes }. Числа идут через step секунд.
 * Ответ на каждую — какие тревоги звучали: [{ from, to, alertname, severity, … }], время в минутах. every — с какой точностью, в минутах.
 */
export async function play(stories, { step = 15, every = 1 } = {}) {
  const tests = stories.map(({ series, minutes }, story) => ({
    interval: `${step}s`,
    input_series: Object.entries(series).map(([name, values]) => ({ series: name, values: values.join(" ") })),
    promql_expr_test: Array.from({ length: Math.floor(minutes / every) }, (_, i) => (i + 1) * every).slice(1).map((at) => ({
      // Первый отрезок не смотрим: в нулевую минуту рядов ещё нет.
      expr: `label_replace(label_replace(count_over_time(ALERTS{alertstate="firing"}[${every}m]), "lab_at", "${at}", "", ""), "lab_story", "${story}", "", "")`,
      eval_time: `${at}m`, exp_samples: [],
    })),
  }));
  const file = `${mkdtempSync("/tmp/rules-")}/test.yml`;
  writeFileSync(file, JSON.stringify({ rule_files: [RULES], evaluation_interval: `${step}s`, tests }));
  const { out, err } = await run("promtool", ["test", "rules", file]);
  const text = `${out}\n${err}`;
  const broken = /err: (.*)/.exec(text);
  if (broken) throw new Error(`promtool: ${broken[1]}`);

  const answers = stories.map(() => new Map());
  for (const [, labels] of text.matchAll(ROW)) {
    const row = Object.fromEntries([...labels.matchAll(/(\w+)="((?:[^"\\]|\\.)*)"/g)].map(([, name, value]) => [name, value]));
    const { lab_at: at, lab_story: story, alertstate, ...alert } = row;
    if (at === undefined) continue;
    const alerts = answers[Number(story)];
    const key = JSON.stringify(Object.entries(alert).sort());
    if (!alerts.has(key)) alerts.set(key, { alert, times: [] });
    alerts.get(key).times.push(Number(at));
  }
  // Минуты подряд — один звонок.
  return answers.map((alerts) => [...alerts.values()].flatMap(({ alert, times }) => {
    const calls = [];
    for (const at of times.sort((a, b) => a - b)) {
      const last = calls.at(-1);
      if (last && at - last.to <= every) last.to = at;
      else calls.push({ ...alert, from: at, to: at });
    }
    return calls;
  }).sort((a, b) => a.from - b.from));
}
