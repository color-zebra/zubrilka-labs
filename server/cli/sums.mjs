// Отпечатки сборки: код уроков 1-* обязан собираться в то же, что и прежде, до байта. На этом сборщике и этом коде стоит стенд
// расследований, а его самопроверка не поднимает: без сверки правка app/ сломала бы стенд молча.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { lessons, readVersion } from "./code.mjs";

const SERVER = "/workspace/server";
const RECORDED = "/lab/cli/build.sums";

/** Собирает код урока так же, как надзиратель и стенд: без слов в командной строке, из /workspace/server/src в /dist. */
function sumOf(lesson) {
  rmSync(SERVER, { recursive: true, force: true });
  for (const [name, text] of Object.entries(readVersion(lesson))) {
    mkdirSync(dirname(`${SERVER}/${name}`), { recursive: true });
    writeFileSync(`${SERVER}/${name}`, text);
  }
  const hash = createHash("sha256").update(execFileSync("node", ["/lab/app/build.mjs"]));
  for (const name of readdirSync("/dist", { recursive: true }).sort()) {
    if (name === "package.json" || !statSync(`/dist/${name}`).isFile()) continue;
    hash.update(name).update("\0").update(readFileSync(`/dist/${name}`)).update("\0");
  }
  return hash.digest("hex");
}

export const countSums = () => lessons.filter((lesson) => lesson.startsWith("1-")).map((lesson) => `${lesson} ${sumOf(lesson)}`);

/** Уроки, которые собрались не так, как записано. */
export function changedSums() {
  const recorded = readFileSync(RECORDED, "utf8").trim().split("\n");
  return countSums().filter((line) => !recorded.includes(line)).map((line) => line.split(" ")[0]);
}
