// Из TypeScript в JavaScript: папку src — в папку dist, с теми же подпапками.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import ts from "typescript";
import { sourceFiles } from "./sources.mjs";

const HERE = import.meta.dirname;
const { options } = ts.parseJsonConfigFileContent(ts.readConfigFile(`${HERE}/tsconfig.json`, ts.sys.readFile).config, ts.sys, HERE);

/** Один файл. Возвращает первую ошибку, из-за которой его не разобрать, или null. */
export function compileFile(src, dist, name) {
  const { outputText, sourceMapText, diagnostics } = ts.transpileModule(readFileSync(`${src}/${name}`, "utf8"), {
    compilerOptions: options, fileName: name, reportDiagnostics: true,
  });
  mkdirSync(dirname(`${dist}/${name}`), { recursive: true });
  writeFileSync(`${dist}/${name.replace(/\.ts$/, ".js")}`, outputText);
  // Рабочий поток открывают по имени файла, а в исходниках он .ts: пусть находится и так.
  writeFileSync(`${dist}/${name}`, outputText);
  writeFileSync(`${dist}/${name.replace(/\.ts$/, ".js.map")}`, JSON.stringify({ ...JSON.parse(sourceMapText), sourceRoot: "", sources: [`${src}/${name}`] }));
  // Замечания без файла — о настройках сборки, к коду ученика они не относятся.
  const error = diagnostics.find(({ file }) => file);
  if (!error) return null;
  const { line } = ts.getLineAndCharacterOfPosition(error.file, error.start);
  return `${name}, строка ${line + 1}: ${ts.flattenDiagnosticMessageText(error.messageText, " ")}`;
}

/** Вся папка заново. Возвращает первую ошибку или null. */
export function compile(src, dist) {
  if (existsSync(dist)) for (const name of readdirSync(dist)) if (name !== "package.json") rmSync(`${dist}/${name}`, { recursive: true });
  return sourceFiles(src).map((name) => compileFile(src, dist, name)).find(Boolean) ?? null;
}

/** Ошибки типов одним текстом; пустой — ошибок нет. */
export function checkTypes(src) {
  const program = ts.createProgram(sourceFiles(src).map((name) => `${src}/${name}`), { ...options, rootDir: src, noEmit: true });
  const host = { getCurrentDirectory: () => src, getCanonicalFileName: (name) => name, getNewLine: () => "\n" };
  return ts.formatDiagnostics(ts.getPreEmitDiagnostics(program), host);
}
