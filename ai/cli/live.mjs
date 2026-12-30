// Команды, которые разговаривают с настоящей моделью через сервер ученика.
import { readFileSync } from "node:fs";
import { LAB, sleep, Stop } from "./world.mjs";

/** [имя, зачем нужна, сколько гигабайт]. Отдельным файлом, чтобы кэш моделей в CI сбрасывался, только когда меняется этот список. */
export const MODELS = JSON.parse(readFileSync(`${LAB}/data/models.json`, "utf8"));
const OLLAMA = process.env.MODEL_URL;
const NO_OLLAMA = `Ollama не отвечает по адресу ${OLLAMA}. Поднимите её: docker compose up -d. Журнал: docker compose logs ollama`;

async function installed() {
  for (let i = 0; i < 20; i += 1) {
    const response = await fetch(`${OLLAMA}/api/tags`).catch(() => null);
    if (response?.ok) return (await response.json()).models.map(({ name }) => name);
    await sleep(500);
  }
  throw new Stop(NO_OLLAMA);
}

/** Скачивает недостающие модели. Прервали — в следующий раз Ollama продолжит с того же места. */
export async function models() {
  const have = await installed();
  for (const [name, what, size] of MODELS) {
    if (have.includes(name)) {
      console.log(`${name} — уже есть, ${what}.`);
      continue;
    }
    console.log(`${name} — ${what}, ${String(size).replace(".", ",")} ГБ. Скачиваю.`);
    const response = await fetch(`${OLLAMA}/api/pull`, { method: "POST", body: JSON.stringify({ model: name }) });
    let shown = -1;
    let rest = "";
    let last = {};
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      const lines = (rest + chunk).split("\n");
      rest = lines.pop();
      for (const line of lines.filter(Boolean)) {
        last = JSON.parse(line);
        if (last.error) throw new Stop(`Не скачалось: ${last.error}\nЗапустите команду ещё раз: она продолжит с того же места.`);
        // Кроме самой модели приходят маленькие служебные файлы, их ход не интересен.
        const tenth = last.total > 1e8 ? Math.floor(((last.completed ?? 0) / last.total) * 10) : -1;
        if (tenth > shown) console.log(`  ${(shown = tenth) * 10} %`);
      }
    }
    if (last.status !== "success") throw new Stop("Скачивание прервалось. Запустите команду ещё раз: она продолжит с того же места.");
  }
  console.log("Все модели на месте.");
}

/** Запрос к серверу ученика. Модель на процессоре думает долго, поэтому раз в десять секунд говорим, что всё живо. */
export async function call(method, path, body, headers = {}) {
  const began = Date.now();
  const timer = setInterval(() => console.log(`  …модель думает, прошло ${Math.round((Date.now() - began) / 1000)} с`), 10_000);
  try {
    const response = await fetch(`http://server:3000${path}`, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(280_000) });
    const answer = await response.json();
    if (!response.ok) throw new Stop(`Сервер ответил кодом ${response.status}: ${answer.error}. Причина — в журнале: docker compose logs --tail 20 server`);
    return { answer, seconds: (Date.now() - began) / 1000 };
  } catch (error) {
    if (error instanceof Stop) throw error;
    throw new Stop(error.name === "TimeoutError" ? "Сервер не ответил почти за пять минут." : "Сервер не отвечает. Поднят ли он: docker compose up -d. Журнал: docker compose logs server");
  } finally {
    clearInterval(timer);
  }
}

const seconds = (value) => `${value.toFixed(1).replace(".", ",")} с`;

export async function askLive(question, headers) {
  if (!question) throw new Stop('Что спросить? Например: lab ask "Когда вернут залог?"');
  console.log("Спрашиваю помощника.");
  const { answer, seconds: took } = await call("POST", "/ask", { question }, headers);
  console.log(`\n${answer.answer}`);
  if (answer.quote) console.log(`\nЦитата: «${answer.quote}»`);
  if (answer.reason) console.log(`\nПричина, на сайте её не видно: ${answer.reason}.`);
  console.log(`\n${answer.human ? "Вопрос ушёл человеку" : "Ответил помощник"}. Заняло ${seconds(took)}${answer.tokensIn ? `, модель прочитала ${answer.tokensIn} токенов` : ""}.`);
}

export const letter = () => askLive(readFileSync(`${LAB}/data/letter.txt`, "utf8").trim());

export async function parseLive(value) {
  const listings = readFileSync(`${LAB}/data/listings.txt`, "utf8").trim().split("\n\n");
  const text = listings[Number(value) - 1] ?? value;
  if (!text) throw new Stop(`Какое объявление разобрать? От 1 до ${listings.length} или свой текст в кавычках: lab parse 1`);
  console.log(`Объявление: ${text}`);
  const { answer, seconds: took } = await call("POST", "/listings/parse", { text });
  console.log(`\n${Object.entries(answer.listing).map(([name, field]) => `  ${name.padEnd(8)}${field}`).join("\n")}\n\nПроверить человеку: ${answer.doubts.join(", ") || "ничего"}. Заняло ${seconds(took)}.`);
}

const AS = { лида: "key-lida", тимур: "key-timur", нина: "key-nina" };
/** Кто спрашивает: lab ask "…" Лида. Без имени — человек, который не вошёл на сайт. */
export function whoIs(name) {
  if (!name) return {};
  const key = AS[name.normalize("NFC").toLowerCase()];
  if (!key) throw new Stop(`Жильца «${name}» нет. Есть: Лида, Тимур, Нина.`);
  return { authorization: `Bearer ${key}` };
}

/** Что нашёл поиск, без ответа модели. */
export async function findLive(question, headers) {
  if (!question) throw new Stop('Что искать? Например: lab find "Когда вернут залог?"');
  const { answer } = await call("GET", `/search?q=${encodeURIComponent(question)}`, undefined, headers);
  console.log(answer.map(({ text, score }, i) => `${i + 1}. Похожесть ${score.toFixed(2).replace(".", ",")}\n${text.trim()}`).join("\n\n"));
}

/** Проверка поиска на вопросах Веры. */
export async function searchLive(mode) {
  const words = mode?.normalize("NFC") === "слова";
  if (mode && !words) throw new Stop("Как искать? lab search — по смыслу, lab search слова — по смыслу и по словам вместе.");
  const { answer, seconds: took } = await call("GET", `/search/check${words ? "?words" : ""}`);
  console.log(`Нужная фраза в первых трёх кусках: ${answer.found} из ${answer.total}. Заняло ${seconds(took)}.`);
  if (answer.missed.length > 0) console.log(`\nНе нашлось:\n${answer.missed.map((question) => `  ${question}`).join("\n")}`);
}

const lines = (rows) => rows.map((row) => `  ${row}`).join("\n");

/** Отчёт о судье на записанных ответах. */
export async function judgeLive() {
  const { answer } = await call("GET", "/evals/judge");
  console.log(`Ответов с разметкой человека: ${answer.total}.
Судья согласен с человеком: ${answer.agreed} из ${answer.total}, это ${Math.round((answer.agreed / answer.total) * 100)} %.

Плохих ответов: ${answer.bad}, судья заметил ${answer.caught}.
Хороших ответов: ${answer.good}, судья зря забраковал ${answer.rejected}.`);
  if (answer.missed.length > 0) console.log(`\nПлохие ответы, которые судья похвалил:\n${lines(answer.missed.map(({ question, answer: text }) => `${question} → ${text}`))}`);
}

/** Сравнение старой и новой версии помощника по группам вопросов. */
export async function releaseLive() {
  const { answer } = await call("GET", "/evals/release");
  const { before, runs, worse } = answer;
  const share = (scores) => {
    const all = Object.values(scores);
    return `${Math.round((all.reduce((sum, { good }) => sum + good, 0) / all.reduce((sum, { total }) => sum + total, 0)) * 100)} %`;
  };
  const row = (name, ...cells) => name.padEnd(14) + cells.map((cell) => String(cell).padStart(9)).join("");
  console.log(row("вопросы", "всего", "было", ...runs.map((_, i) => `стало, ${i + 1}`)));
  for (const [group, { good, total }] of Object.entries(before)) console.log(row(group, total, good, ...runs.map((run) => run[group]?.good ?? "нет")));
  console.log(row("хороших", "", share(before), ...runs.map(share)));
  console.log(worse.length === 0 ? "\nСтало не хуже: можно выпускать." : `\nВыпускать нельзя, стало хуже: ${worse.join(", ")}.`);
}

/** Страница «Мои просмотры» и кнопка «Подтвердить» на ней. */
export async function visitsLive(name, proposal) {
  if (!name) throw new Stop("Чьи просмотры показать? Например: lab visits Лида");
  const headers = whoIs(name);
  if (proposal) {
    const { answer } = await call("POST", "/visits/confirm", { proposal: Number(proposal) }, headers);
    console.log(answer.cancelled ? "Подтверждено.\n" : "Подтверждать нечего: такого предложения нет или его уже подтвердили.\n");
  }
  const { answer } = await call("GET", "/visits", undefined, headers);
  const status = { planned: "запланирован", cancelled: "отменён", waiting: "ждёт подтверждения", done: "подтверждено" };
  for (const { address, day, status: now } of answer.visits) console.log(`Просмотр: ${address}, ${day} — ${status[now]}.`);
  for (const { id, status: now } of answer.proposals) console.log(`Предложение № ${id}, отменить просмотр — ${status[now]}.`);
}
