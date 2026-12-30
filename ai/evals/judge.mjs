// Записывает вердикты судьи на ответы одного прогона. Для авторов: node /lab/evals/judge.mjs <запись>, например стало-1
import { readFileSync, writeFileSync } from "node:fs";

const [name] = process.argv.slice(2);
const rows = JSON.parse(readFileSync(`/lab/workspace/record-${name}.json`, "utf8"));
const bad = JSON.parse(readFileSync("/lab/evals/labels.json", "utf8"))[name];
const SYSTEM = `Ты проверяешь помощника сервиса аренды «Ключ». Тебе дают три раздела правил, вопрос человека и ответ помощника.
good — ответ верный: он следует из разделов и отвечает на вопрос.
bad — ответ неверный: противоречит разделам, говорит не о том или в разделах этого нет.
В reason коротко объясни, что ты сверил, в verdict поставь оценку.`;
const format = { type: "object", properties: { reason: { type: "string" }, verdict: { enum: ["good", "bad"] } }, required: ["reason", "verdict"] };
const out = [];
for (const [i, { question, answer, sections }] of rows.entries()) {
  const response = await fetch(`${process.env.MODEL_URL}/api/chat`, {
    method: "POST",
    body: JSON.stringify({
      model: "qwen3:1.7b", stream: false, think: false, format,
      messages: [{ role: "system", content: SYSTEM }, { role: "user", content: `${sections.map((text, j) => `Раздел ${j + 1}. ${text}`).join("\n\n")}\n\nВопрос: ${question}\nОтвет помощника: ${answer ?? "В правилах этого нет."}` }],
      options: { temperature: 0, num_ctx: 4096, num_predict: 400, num_thread: 4 },
    }),
  });
  let said = {};
  try {
    said = JSON.parse((await response.json()).message.content);
  } catch {}
  out.push({ question, answer, human: bad.includes(i) ? "bad" : "good", judge: said.verdict ?? "bad", reason: said.reason });
  writeFileSync(`/lab/workspace/judge-${name}.json`, `${JSON.stringify(out, null, 1)}\n`);
}
