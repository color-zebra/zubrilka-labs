// Коды от дверей: соседняя программа на той же машине. Она обязана работать, что бы ни делали с «Уборкой».
import { createServer } from "node:http";

createServer((request, response) => {
  response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
  response.end(`${JSON.stringify({ program: "Коды от дверей", door: "13", code: "4071" })}\n`);
}).listen(4300, "0.0.0.0", () => console.log("Коды от дверей: слушаю 0.0.0.0:4300"));
