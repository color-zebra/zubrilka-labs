// Правила границ: кто из файлов сервера кого импортирует. Правила пишет ученик, в borders.mjs; читает импорты dependency-cruiser.
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { cruise } from "dependency-cruiser";
import { BORDERS, SRC } from "./code.mjs";
import { Stop } from "./world.mjs";

/** Папка модуля: bookings. У файлов в корне src модуля нет, называем сам файл. */
const moduleOf = (file) => /^src\/([^/]+)/.exec(file)?.[1] ?? file;
/** Из пути пакета показываем начало, по которому его и запрещают: node_modules/pg. */
const packageOf = (file) => /node_modules\/(?:@[^/]+\/)?[^/]+/.exec(file)?.[0];

/** Правила ученика: { rules, known }. */
async function readRules() {
  if (!existsSync(BORDERS)) throw new Stop("Нет файла workspace/server/borders.mjs. Верните его: lab reset");
  // Модуль Node запоминает по адресу, поэтому каждый раз читаем новую копию.
  const copy = `${mkdtempSync("/tmp/borders-")}/borders.mjs`;
  copyFileSync(BORDERS, copy);
  const { default: rules, known = [] } = await import(copy).catch((error) => {
    throw new Stop(`Файл borders.mjs не читается: ${error.message}`);
  });
  if (!Array.isArray(rules) || !Array.isArray(known)) throw new Stop("В borders.mjs должны остаться список правил в export default и список known.");
  return { rules: rules.filter(Boolean), known };
}

/**
 * Нарушения: [{ rule, from, to, chain }]. chain — круг по файлам, у остальных правил его нет.
 * plant — файлы, которые проверка подкладывает в копию кода: { "src/search/probe.ts": текст }.
 */
export async function violations(plant = {}) {
  const { rules, known } = await readRules();
  const dir = mkdtempSync("/tmp/cruise-");
  try {
    cpSync(SRC, `${dir}/src`, { recursive: true });
    // Пакеты лежат рядом с src, поэтому и путь у них обычный: node_modules/pg/…, а не ../../node_modules/pg/…
    symlinkSync("/node_modules", `${dir}/node_modules`);
    for (const [name, text] of Object.entries(plant)) {
      mkdirSync(dirname(`${dir}/${name}`), { recursive: true });
      writeFileSync(`${dir}/${name}`, text);
    }
    const { output } = await cruise(["src"], {
      baseDir: dir, validate: true, ruleSet: { forbidden: rules }, tsPreCompilationDeps: true, doNotFollow: { path: "node_modules" }, knownViolations: known,
      preserveSymlinks: true,
    }).catch((error) => {
      throw new Stop(`Правило в borders.mjs записано с ошибкой. ${error.message.split(", ")[0]}`);
    });
    return output.summary.violations.filter(({ rule }) => rule.severity === "error").map(({ rule, from, to, cycle }) => ({
      rule: rule.name, from, to: packageOf(to) ?? to, chain: cycle && [from, ...cycle.map(({ name }) => name)],
    }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Круг печатаем один раз, сколько бы файлов через него ни проходило: «bookings → money → bookings». */
export function describe(found) {
  const lines = [];
  const circles = new Map();
  for (const { rule, from, to, chain } of found) {
    if (!chain) lines.push(`  ${from} → ${to}\n    нарушено правило «${rule}»`);
    else {
      const modules = chain.map(moduleOf).filter((name, i, all) => name !== all[i - 1]);
      const key = [...new Set(modules)].sort().join();
      if (!circles.has(key) || circles.get(key).chain.length > chain.length) circles.set(key, { rule, chain, modules });
    }
  }
  for (const { rule, chain, modules } of circles.values()) {
    lines.push(`  Круг: ${modules.length > 1 ? modules.join(" → ") : "внутри одного модуля"}\n${chain.map((file) => `    ${file}`).join("\n")}\n    нарушено правило «${rule}»`);
  }
  return lines;
}
