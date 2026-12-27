// Отпечаток кода ученика: по нему команда lab понимает, что надзиратель уже запустил именно этот код.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";

/** null — файл исчез прямо сейчас, посмотреть ещё раз; "" — кода нет. */
export function fingerprint(dir) {
  if (!existsSync(dir)) return "";
  try {
    const names = readdirSync(dir).filter((name) => name.endsWith(".ts")).sort();
    if (!names.includes("main.ts")) return "";
    const hash = createHash("sha256");
    for (const name of names) hash.update(name).update("\0").update(readFileSync(`${dir}/${name}`)).update("\0");
    return hash.digest("hex");
  } catch {
    return null;
  }
}
