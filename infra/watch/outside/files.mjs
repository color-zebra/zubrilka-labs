// Какие файлы ученика читает программа и отпечаток их содержимого: по нему видно, запущено ли то, что сохранено.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";

export const FOLDER = process.env.LAB_FOLDER ?? "/home/duty/breakfast";

/** Имена файлов папки и её подпапок. Папки old и скрытые файлы не считаются. */
export function list(folder = FOLDER, inside = "") {
  return readdirSync(`${folder}/${inside}`).flatMap((name) => {
    const path = `${inside}${name}`;
    if (name.startsWith(".") || path === "old") return [];
    return isFolder(`${folder}/${path}`) ? list(folder, `${path}/`) : [path];
  }).sort();
}
function isFolder(path) {
  try { readdirSync(path); return true; } catch { return false; }
}

/** Отпечаток файлов, подходящих под условие. Пустая строка — таких файлов нет. */
export function print(fits) {
  try {
    const files = list().filter(fits);
    if (files.length === 0) return "";
    return createHash("sha1").update(files.map((file) => `${file}\0${readFileSync(`${FOLDER}/${file}`, "utf8")}`).join("\0")).digest("hex");
  } catch {
    return ""; // Файл как раз переписывают: посмотрим в следующий раз.
  }
}

/** Когда эти файлы сохраняли. Содержимого мало: файл могли изменить и вернуть, пока программа его читала. */
export function stamp(fits) {
  try {
    return list().filter(fits).map((file) => `${file} ${statSync(`${FOLDER}/${file}`).mtimeMs}`).join("\n");
  } catch {
    return "";
  }
}

export const CODE = (file) => file.endsWith(".mjs");
export const TRACES = (file) => file === "traces.yaml";
