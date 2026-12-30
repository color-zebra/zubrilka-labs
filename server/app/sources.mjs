// Код ученика: какие в нём файлы и чем он отличается от прежнего.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";

/** Файлы TypeScript вместе с подпапками: main.ts, prices/index.ts. */
export const sourceFiles = (dir) =>
  existsSync(dir) ? readdirSync(dir, { recursive: true }).map((name) => name.replaceAll("\\", "/")).filter((name) => name.endsWith(".ts")).sort() : [];

/**
 * Отпечаток кода: по нему команда lab понимает, что надзиратель уже запустил именно этот код.
 * null — файл исчез прямо сейчас, посмотреть ещё раз; "" — кода нет.
 */
export function fingerprint(dir) {
  try {
    const names = sourceFiles(dir);
    if (!names.includes("main.ts")) return "";
    const hash = createHash("sha256");
    for (const name of names) hash.update(name).update("\0").update(readFileSync(`${dir}/${name}`)).update("\0");
    return hash.digest("hex");
  } catch {
    return null;
  }
}
