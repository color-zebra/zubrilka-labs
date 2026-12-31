// Маленький ассистент: модель, список инструментов с сервера ученика и цикл «модель просит — мы вызываем — отдаём ей ответ».
// Так же, только сложнее, устроены настоящие ассистенты. О «Ключе» он знает одно: адрес сервера.
import { connect } from "./mcp.mjs";
import { Stop, tokens } from "./world.mjs";

const MODEL = "qwen3:1.7b";
const STEPS = 5;

/** Маленькая модель иногда пишет вызов обычным текстом: {"name": "…", "arguments": {…}}. Это тот же вызов, принимаем и его. */
function callsIn({ tool_calls: calls, content }, tools) {
  if (calls?.length) return calls;
  try {
    const said = JSON.parse(content.replace(/<\/?tool_call>/g, ""));
    if (tools.some(({ name }) => name === said.name)) return [{ function: { name: said.name, arguments: said.arguments ?? {} } }];
  } catch {}
  return [];
}

async function think(messages, tools) {
  const response = await fetch(`${process.env.MODEL_URL}/api/chat`, {
    method: "POST",
    body: JSON.stringify({
      model: MODEL, messages, stream: false, think: false,
      tools: tools.map(({ name, description, inputSchema }) => ({ type: "function", function: { name, description, parameters: inputSchema } })),
      options: { temperature: 0, num_ctx: 4096, num_predict: 700, num_thread: Number(process.env.MODEL_THREADS ?? 4) },
    }),
  }).catch(() => {
    throw new Stop("Ollama не отвечает. Поднимите её: docker compose up -d");
  });
  const body = await response.json();
  if (!response.ok) throw new Stop(`Модель ответила ошибкой: ${body.error}`);
  return body;
}

export async function assistant(question, { authorization } = {}) {
  if (!question) throw new Stop('О чём попросить? Например: lab assistant "Найди двушку до 45 тысяч"');
  const { tools, call, close } = await connect("http://server:3000", authorization?.replace("Bearer ", ""));
  console.log(tools.length === 0 ? "Инструментов на сервере нет, отвечать придётся по памяти." : `Инструменты: ${tools.map(({ name }) => name).join(", ")}.`);
  const messages = [
    { role: "system", content: "Ты личный ассистент. О квартирах, договорах и просмотрах сам ничего не знаешь: сначала вызови подходящий инструмент, потом ответь по тому, что он вернул. Отвечай по-русски, коротко." },
    { role: "user", content: question },
  ];
  for (let step = 1; step <= STEPS; step += 1) {
    console.log("  …модель думает");
    const { message, prompt_eval_count: read } = await think(messages, tools);
    const calls = callsIn(message, tools);
    messages.push({ ...message, ...(calls.length > 0 && { content: "", tool_calls: calls }) });
    if (calls.length === 0) {
      console.log(`\nАссистент: ${message.content.trim()}\n\nПоследний вопрос к модели — ${tokens(read)}.`);
      return close();
    }
    for (const { function: { name, arguments: args } } of calls) {
      const { text, isError } = await call(name, args);
      const rows = text.split("\n");
      console.log(`\nВызвал ${name} ${JSON.stringify(args)}\n${isError ? "Ошибка: " : ""}${rows.slice(0, 4).join("\n")}${rows.length > 4 ? `\n… и ещё строк: ${rows.length - 4}` : ""}\n`);
      messages.push({ role: "tool", tool_name: name, content: isError ? `Ошибка: ${text}` : text });
    }
  }
  console.log(`\nАссистент не уложился в ${STEPS} шагов.`);
  await close();
}
