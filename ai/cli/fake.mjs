// Поддельная Ollama. Проверка подставляет её серверу ученика вместо настоящей: она отвечает по сценарию, запоминает, что ей
// прислали, и считает вызовы. Поэтому итог проверки не зависит от того, что придумала модель.
//
// Что она повторяет за настоящей (версия 0.17.7, снято пробой и по коду server/prompt.go и runner.go):
// — вопрос длиннее окна: сначала выпадают старые сообщения, кроме system. Не помогло — вырезается начало промпта, первые 4 токена
//   остаются. Ответ при этом 200, а prompt_eval_count равен окну. С truncate: false — 400 и «exceeds the context length»;
// — окно по умолчанию 4096.
import http from "node:http";

const DEFAULT_WINDOW = 4096;
/** Русский текст у qwen3 — около 2,8 знака на токен. */
const CHARS = 2.8;
export const tokensOf = (text) => Math.ceil(text.length / CHARS);

const textOf = (messages) => messages.map(({ role, content }) => `<${role}>\n${content ?? ""}`).join("\n");

/** Что из вопроса увидит модель. null — вопрос не поместился, а обрезать запретили. */
function see({ messages, truncate = true, options = {} }) {
  const window = options.num_ctx ?? DEFAULT_WINDOW;
  let text = textOf(messages);
  if (tokensOf(text) <= window) return { text, tokens: tokensOf(text), cut: false };
  if (!truncate) return null;
  for (let i = 1; i < messages.length; i += 1) {
    text = textOf([...messages.slice(0, i).filter(({ role }) => role === "system"), ...messages.slice(i)]);
    if (tokensOf(text) <= window) return { text, tokens: tokensOf(text), cut: true };
  }
  return { text: text.slice(0, Math.floor(4 * CHARS)) + text.slice(-Math.floor((window - 4) * CHARS)), tokens: window, cut: true };
}

const stem = (word) => (/\d/.test(word) ? word : word.slice(0, 5));
const wordsOf = (text) => (text.toLowerCase().replaceAll("ё", "е").match(/[\p{L}\d]+(?:-\d+)?/gu) ?? []).filter((word) => word.length > 2 || /\d/.test(word)).map(stem);

/** Вектор вместо модели: какие слова есть в тексте. Одинаковый текст — одинаковый вектор на любой машине. */
export function vectorOf(text) {
  const vector = new Array(512).fill(0);
  for (const word of new Set(wordsOf(text))) {
    let hash = 7;
    for (const char of word) hash = (hash * 31 + char.codePointAt(0)) % 1_000_003;
    vector[hash % 512] += 1;
  }
  const length = Math.hypot(...vector) || 1;
  return vector.map((x) => x / length);
}

/**
 * chat(вопрос) — сценарий: { json }, { text }, { calls }, { status, error }, { hang: true }. Может быть async.
 * В вопросе: seen — что увидела модель, last — последнее сообщение человека, model, format, messages, number — какой это вызов по счёту.
 */
export async function startFake() {
  const fake = { chats: [], embeds: [], aborted: 0, chat: () => ({ text: "Привет!" }), embedFails: false, embedHangs: false };
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const send = (status, body) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return send(400, { error: "invalid json" });
    }
    if (request.url === "/api/embed") {
      const texts = [body.input].flat();
      if (fake.embedHangs) return;
      if (fake.embedFails) return send(500, { error: "model runner has unexpectedly stopped" });
      fake.embeds.push({ model: body.model, texts });
      return send(200, { model: body.model, embeddings: texts.map((text) => vectorOf(text.replace(/^task: .*?query: |^title: .*? \| text: /s, ""))) });
    }
    if (request.url !== "/api/chat") return send(404, { error: "404 page not found" });
    const seen = see(body);
    if (!seen) return send(400, { error: "the input length exceeds the context length" });
    const ask = { ...body, seen: seen.text, cut: seen.cut, tokens: seen.tokens, last: body.messages.findLast(({ role }) => role === "user")?.content ?? "", number: fake.chats.length + 1 };
    fake.chats.push(ask);
    response.on("close", () => {
      if (!response.writableEnded) fake.aborted += 1;
    });
    const said = await fake.chat(ask);
    if (said.hang || response.destroyed) return;
    if (said.status) return send(said.status, { error: said.error ?? "model runner has unexpectedly stopped" });
    const content = said.json === undefined ? (said.text ?? "") : JSON.stringify(said.json);
    send(200, {
      model: body.model, done: true, done_reason: "stop",
      message: { role: "assistant", content, ...(said.calls && { tool_calls: said.calls.map(([name, args], index) => ({ function: { index, name, arguments: args } })) }) },
      prompt_eval_count: seen.tokens, eval_count: tokensOf(content) + 5, total_duration: 5e6,
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  fake.url = `http://127.0.0.1:${server.address().port}`;
  fake.close = () => (server.closeAllConnections(), server.close());
  return fake;
}
