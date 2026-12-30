// Команда build: то, что на работе делает сборка на каждую правку. Типы и правила границ; сервер она не трогает.
import { existsSync } from "node:fs";
import { checkTypes } from "../app/compile.mjs";
import { describe, violations } from "./borders.mjs";
import { BORDERS, readVersion, SRC } from "./code.mjs";
import { currentLesson } from "./db.mjs";

export async function build() {
  const types = checkTypes(SRC).trim();
  console.log(types ? `Типы: есть ошибки.\n${types}\n` : "Типы: ошибок нет.");
  if (!existsSync(BORDERS) && !("borders.mjs" in readVersion(await currentLesson()))) {
    console.log("Границы: правил пока нет, они появятся в уроке 2-2.");
    return !types;
  }
  const lines = describe(await violations());
  console.log(lines.length ? `Границы: сборка красная, нарушений ${lines.length}.\n${lines.join("\n")}` : "Границы: нарушений нет.");
  return !types && lines.length === 0;
}
