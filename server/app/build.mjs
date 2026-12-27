// Сборка кода ученика. Отдельный процесс: компилятору нужны сотни мегабайт, а так они сразу возвращаются контейнеру.
// node build.mjs — собрать и напечатать первую ошибку, из-за которой код не разобрать; node build.mjs types — ошибки типов.
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import ts from "typescript";

const SRC = "/workspace/server/src";
const DIST = "/dist";
const { options } = ts.parseJsonConfigFileContent(ts.readConfigFile("/app/tsconfig.json", ts.sys.readFile).config, ts.sys, "/app");
const sources = existsSync(SRC) ? readdirSync(SRC).filter((name) => name.endsWith(".ts")).sort() : [];

function build() {
  for (const name of readdirSync(DIST)) if (name !== "package.json") rmSync(`${DIST}/${name}`);
  let problem = null;
  for (const name of sources) {
    const { outputText, sourceMapText, diagnostics } = ts.transpileModule(readFileSync(`${SRC}/${name}`, "utf8"), {
      compilerOptions: options, fileName: name, reportDiagnostics: true,
    });
    // Замечания без файла — о настройках сборки, к коду ученика они не относятся.
    const error = diagnostics.find(({ file }) => file);
    if (error && !problem) {
      const { line } = ts.getLineAndCharacterOfPosition(error.file, error.start);
      problem = `${name}, строка ${line + 1}: ${ts.flattenDiagnosticMessageText(error.messageText, " ")}`;
    }
    writeFileSync(`${DIST}/${name.replace(/\.ts$/, ".js")}`, outputText);
    // Рабочий поток открывают по имени файла, а в исходниках он .ts: пусть находится и так.
    writeFileSync(`${DIST}/${name}`, outputText);
    writeFileSync(`${DIST}/${name.replace(/\.ts$/, ".js.map")}`, JSON.stringify({ ...JSON.parse(sourceMapText), sourceRoot: "", sources: [`${SRC}/${name}`] }));
  }
  if (problem) console.log(problem);
}

function types() {
  const program = ts.createProgram(sources.map((name) => `${SRC}/${name}`), { ...options, noEmit: true });
  const problems = ts.getPreEmitDiagnostics(program);
  const host = { getCurrentDirectory: () => SRC, getCanonicalFileName: (name) => name, getNewLine: () => "\n" };
  if (problems.length > 0) console.log(ts.formatDiagnostics(problems, host));
}

if (process.argv[2] === "types") types();
else build();
