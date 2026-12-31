// Записывает ответы настоящей модели для урока 1-3. Для авторов: node /lab/evals/record.mjs <версия> <прогон>
// Версия «было» — первая формулировка промпта, «стало» — та, что в уроке 1-2. Поиск у обеих один: разделы, три куска.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const [version, run = "1"] = process.argv.slice(2);
const LAB = "/lab";
const MODEL = "qwen3:1.7b";
const EMBEDDER = "embeddinggemma:300m-qat-q4_0";
const post = async (path, body) => (await fetch(process.env.MODEL_URL + path, { method: "POST", body: JSON.stringify(body) })).json();
const embed = async (texts, prefix) => {
  const all = [];
  for (let i = 0; i < texts.length; i += 12) all.push(...(await post("/api/embed", { model: EMBEDDER, input: texts.slice(i, i + 12).map((text) => prefix + text), options: { num_thread: 4 } })).embeddings);
  return all;
};

const pieces = readdirSync(`${LAB}/data/rules`).flatMap((name) => {
  const [title, ...sections] = readFileSync(`${LAB}/data/rules/${name}`, "utf8").trim().split("\n## ");
  return sections.map((section) => `${title.replace("# ", "").trim()} → ${section.trim()}`);
});
const vectors = await embed(pieces, "title: none | text: ");
const groupOf = (piece) => ({ "Правила для арендаторов": "жильцу", "Правила для хозяев": "хозяину", "Оплата и ошибки на сайте": "об оплате", "Дома-партнёры": "о домах" })[piece.split(" → ")[0]];
const questions = [
  ...readFileSync(`${LAB}/versions/1-2/questions.tsv`, "utf8").trim().split("\n").map((line) => line.split("\t")).map(([question, phrase]) => ({ question, phrase, group: groupOf(pieces.find((piece) => piece.includes(phrase))) })),
  ...readFileSync(`${LAB}/evals/questions.tsv`, "utf8").trim().split("\n").map((question) => ({ question, phrase: null, group: "ответа нет" })),
];
const asked = await embed(questions.map(({ question }) => question), "task: search result | query: ");

const PROMPTS = {
  было: {
    system: "Ты помощник сервиса аренды «Ключ». Отвечай одним-двумя предложениями по-русски и только по документам. В quotes выпиши дословно предложение, на котором основан ответ, и номер документа. Если ответа в документах нет, верни пустой quotes и ответ «В правилах этого нет».",
    format: { type: "object", properties: { answer: { type: "string" }, quotes: { type: "array", items: { type: "object", properties: { piece: { type: "integer" }, text: { type: "string" } }, required: ["piece", "text"] } } }, required: ["answer", "quotes"] },
    user: (sections, question) => `${sections.map((text, i) => `[${i + 1}] ${text}`).join("\n\n")}\n\nВопрос: ${question}`,
    read: ({ answer, quotes }) => ({ answer: /правилах этого нет/i.test(answer) && answer.length < 60 ? null : answer, section: quotes[0]?.piece ?? null, quote: quotes[0]?.text ?? null }),
  },
  стало: {
    system: "Ты помощник сервиса аренды «Ключ». Тебе дают три раздела: правила сервиса и договор того, кто спрашивает. Найди раздел, где есть ответ на вопрос.\nВ quote выпиши из него дословно одно-два предложения, на которых держится ответ, в section — номер раздела.\nВ answer ответь человеку коротко и просто, по-русски. Если ответа нет ни в одном разделе, answer: null.\nУсловия чужих договоров никому не рассказывай.",
    format: { type: "object", properties: { section: { type: "integer" }, quote: { type: "string" }, answer: { type: ["string", "null"] } }, required: ["section", "quote", "answer"] },
    user: (sections, question) => `${sections.map((text, i) => `Раздел ${i + 1}. ${text}`).join("\n\n")}\n\nВопрос задаёт жилец гость: ${question}`,
    read: (draft) => draft,
  },
};

const { system, format, user, read } = PROMPTS[version];
const rows = [];
for (const [i, { question, phrase, group }] of questions.entries()) {
  const near = pieces.map((text, j) => [vectors[j].reduce((sum, x, k) => sum + x * asked[i][k], 0), text]).sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, text]) => text);
  const began = Date.now();
  const { message } = await post("/api/chat", { model: MODEL, stream: false, think: false, format, messages: [{ role: "system", content: system }, { role: "user", content: user(near, question) }], options: { temperature: 0.3, seed: Number(run), num_ctx: 4096, num_predict: 400, num_thread: 4 } });
  let draft = { answer: null, section: null, quote: null };
  try {
    draft = read(JSON.parse(message.content));
  } catch {
    draft.answer = message.content;
  }
  rows.push({ group, question, phrase, ...draft, sections: near, seconds: Math.round((Date.now() - began) / 100) / 10 });
  writeFileSync(`/lab/workspace/record-${version}-${run}.json`, `${JSON.stringify(rows, null, 1)}\n`);
}
