// Переключатели из switches.json. Файл читается при каждом вопросе, поэтому перезапускать программы не нужно.
import { readFileSync } from "node:fs";
import { log } from "./log.mjs";

let last = {};

export function isOn(name) {
  try {
    last = JSON.parse(readFileSync("switches.json", "utf8"));
  } catch (error) {
    log.error("switches.json не прочесть, переключатели остались прежними", { error: error.message });
  }
  return last[name] === true;
}
