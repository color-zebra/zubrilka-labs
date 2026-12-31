// Сверяет поддельную Ollama с настоящей: одни и те же запросы — одно и то же поведение. Для авторов и CI.
import { startFake, tokensOf } from "./fake.mjs";

const SMALL = "qwen3:0.6b";
const AGENT = "qwen3:1.7b"; // младшая модель инструмент зовёт не всегда, а сверяем форму ответа, не её выбор
const EMBEDDER = "embeddinggemma:300m-qat-q4_0";
const long = "Мы с сестрой переезжаем и хотим рассказать всё по порядку. ".repeat(40);
const schema = { type: "object", properties: { floor: { type: ["integer", "null"] }, pets: { enum: ["yes", "no", "unknown"] } }, required: ["floor", "pets"] };

async function post(base, path, body) {
  const response = await fetch(base + path, { method: "POST", body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
}
const chat = (more, options) => ({ model: SMALL, stream: false, think: false, messages: [{ role: "system", content: "Отвечай по-русски." }, { role: "user", content: "Привет!" }], ...more, options: { temperature: 0, num_predict: 60, num_thread: Number(process.env.MODEL_THREADS ?? 4), ...options } });

export async function real() {
  const fake = await startFake();
  fake.chat = ({ format, tools }) => (tools ? { calls: [["weather", { city: "Казань" }]] } : format ? { json: { floor: null, pets: "unknown" } } : { text: "Привет!" });
  const long_ = { messages: [{ role: "system", content: "Отвечай по-русски." }, { role: "user", content: long }] };
  const weather = { type: "function", function: { name: "weather", description: "Показывает погоду в городе.", parameters: { type: "object", properties: { city: { type: "string" } }, required: ["city"] } } };
  const cases = [
    ["длинный вопрос молча обрезан до размера окна", "/api/chat", chat(long_, { num_ctx: 512, num_predict: 5 }), ({ status, body }) => [status, body.prompt_eval_count]],
    ["длинный вопрос с запретом обрезки — ошибка", "/api/chat", chat({ ...long_, truncate: false }, { num_ctx: 512 }), ({ status, body }) => [status, body.error?.includes("context length")]],
    ["ответ по схеме: все поля на месте, null разрешён", "/api/chat", chat({ format: schema }), ({ status, body }) => [status, Object.keys(JSON.parse(body.message.content)).join()]],
    ["вызов инструмента приходит в tool_calls, аргументы — объектом", "/api/chat", chat({ model: AGENT, tools: [weather], messages: [{ role: "user", content: "Какая погода в Казани? Вызови инструмент weather." }] }), ({ status, body }) => [status, body.message.tool_calls?.[0].function.name, typeof body.message.tool_calls?.[0].function.arguments]],
  ];
  let ok = true;
  const say = (good, what, details = "") => (console.log(`${good ? "OK  " : "ПЛОХО"} ${what}${details}`), (ok &&= good));
  for (const [what, path, body, view] of cases) {
    const [mine, theirs] = [view(await post(fake.url, path, body)), view(await post(process.env.MODEL_URL, path, body).catch((error) => ({ status: error.message, body: { message: { content: "{}" } } })))];
    say(`${mine}` === `${theirs}`, what, ` — подделка: ${mine}; настоящая: ${theirs}`);
  }
  const { body } = await post(process.env.MODEL_URL, "/api/embed", { model: EMBEDDER, input: ["ключи", "залог"] });
  const lengths = body.embeddings.map((vector) => Math.hypot(...vector));
  say(lengths.length === 2 && lengths.every((length) => Math.abs(length - 1) < 0.001), "векторы: по одному на текст, длина 1", ` — ${body.embeddings[0].length} чисел`);
  const { body: counted } = await post(process.env.MODEL_URL, "/api/chat", chat(long_, { num_ctx: 4096, num_predict: 5 }));
  say(Math.abs(counted.prompt_eval_count / tokensOf(long) - 1) < 0.35, "знаков на токен примерно столько же", ` — настоящая насчитала ${counted.prompt_eval_count}, подделка ${tokensOf(long)}`);
  fake.close();
  return ok;
}
