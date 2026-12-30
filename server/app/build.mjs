// Сборка кода ученика. Отдельный процесс: компилятору нужны сотни мегабайт, а так они сразу возвращаются контейнеру.
// node build.mjs — собрать и напечатать первую ошибку, из-за которой код не разобрать; node build.mjs types — ошибки типов.
// Этим же файлом собирает свой сервер стенд расследований: на том же коде результат обязан быть тем же до байта.
import { checkTypes, compile } from "./compile.mjs";

const SRC = "/workspace/server/src";
const problem = process.argv[2] === "types" ? checkTypes(SRC) : compile(SRC, "/dist");
if (problem) console.log(problem);
