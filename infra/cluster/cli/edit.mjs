// Правки файлов, записанные так, как их видит ученик в решении, — обычным диффом:
//
// manifests/site.yaml
//              httpGet:
// -              path: /health
// +              path: /alive
//
// Имя файла — отдельной строкой. Первая колонка — знак: «-» убрать, «+» вписать, пробел — соседняя строка, по таким и находится
// место. Дальше строка файла целиком. Пустая строка разделяет куски, «# …» — пояснение.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { TOURS } from "./world.mjs";

export function parse(text) {
  const edits = [];
  let file = null;
  let hunk = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("#")) continue;
    if (!line.trim()) hunk = null;
    else if (/^[\w./-]+\.(yaml|sh|txt)$/.test(line)) { file = line.trim(); hunk = null; }
    else {
      if (!file) throw new Error(`Правка без имени файла: ${line}`);
      if (!hunk) edits.push(hunk = { file, lines: [] });
      hunk.lines.push({ sign: line[0], text: line.slice(1) });
    }
  }
  return edits;
}

export function edit(text) {
  for (const { file, lines } of parse(text)) {
    const path = `${TOURS}/${file}`;
    // Файла ещё нет, и все строки с плюсом — значит, ученик его создаёт.
    if (!existsSync(path) && lines.every(({ sign }) => sign === "+")) {
      writeFileSync(path, `${lines.map((line) => line.text).join("\n")}\n`);
      continue;
    }
    const now = readFileSync(path, "utf8").split("\n");
    const old = lines.filter(({ sign }) => sign !== "+").map((line) => line.text);
    const fresh = lines.filter(({ sign }) => sign !== "-").map((line) => line.text);
    const places = now.flatMap((_, i) => (old.every((line, j) => now[i + j] === line) ? [i] : []));
    if (places.length !== 1) throw new Error(`${file}: место правки нашлось ${places.length} раз:\n${old.join("\n")}`);
    now.splice(places[0], old.length, ...fresh);
    writeFileSync(path, now.join("\n"));
  }
}
