import { count } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

const isDocument = (text) => text.startsWith("title:");
/** Тексты кусков, для которых сервер попросил векторы: без подсказки модели впереди. */
const embedded = (fake) => fake.embeds.flatMap(({ texts }) => texts).filter(isDocument).map((text) => text.replace(/^title: .*? \| text: /s, ""));

/** Ждёт, пока сервер построит индекс, и возвращает, что он ответил. */
const refresh = async ({ post }) => (await post("/index/refresh", {}, { timeout: 10_000 }));

const short = (text, size = 90) => `«${text.replace(/\s+/g, " ").slice(0, size)}${text.length > size ? "…" : ""}»`;

const RULES = {
  "rules/bikes.md": `# Велосипеды

## Где хранить

Велосипед можно оставить в подвале. Ключ от подвала у старшей по дому, она живёт в квартире 4.

## Летний прокат

С мая по сентябрь прокат бесплатный.

Берут не больше двух велосипедов на семью. Вернуть их нужно до 21 часа.
`,
  "rules/rooms.md": `# Общая комната

## Как записаться

Записаться можно за неделю. Комнату дают на три часа.
`,
};

/** Договоры, похожие друг на друга как две капли воды: различаются номером, именем и числами. */
const contract = (number, tenant, name, deposit) => ({ number, tenant, text: `Договор № ${number}. Жилец — ${name}. Плата — ${deposit} ₽ в месяц, залог — ${deposit} ₽. С животными нельзя.` });
const strangers = Array.from({ length: 120 }, (_, i) => contract(2000 + i, `guest-${i}`, `Сосед ${i}`, 30_000 + i * 100));

export default {
  title: "Помощник нашёл не то",
  tasks: [
    {
      file: "recall.ts",
      start: false,
      async probe({ module }) {
        const { foundInTop3 } = await module("recall.ts");
        const result = (phrase, ...pieces) => ({ question: "Вопрос?", phrase, pieces });
        const cases = [
          ["нужный кусок на первом, втором и третьем месте", 3, [result("5 дней", "вернут за 5 дней", "б", "в", "г"), result("5 дней", "а", "вернут за 5 дней", "в", "г"), result("5 дней", "а", "б", "вернут за 5 дней", "г")]],
          ["нужный кусок только на четвёртом месте", 0, [result("5 дней", "а", "б", "в", "вернут за 5 дней")]],
          ["нужного куска нет совсем", 0, [result("5 дней", "а", "б", "в", "г")]],
          ["нужная фраза сразу в двух кусках из трёх: вопрос всё равно один", 1, [result("5 дней", "вернут за 5 дней", "ждать 5 дней", "в")]],
          ["фразу разрезали: начало в одном куске, конец в другом", 0, [result("вернут за 5 дней", "деньги вернут за 5", " дней", "в")]],
          ["нашёлся всего один кусок, и он нужный", 1, [result("5 дней", "вернут за 5 дней")]],
          ["вопросов нет", 0, []],
        ];
        for (const [what, wanted, results] of cases) {
          let got;
          try {
            got = foundInTop3(results);
          } catch (error) {
            return [`Случай: ${what}. Функция упала: ${error.message}`];
          }
          if (got !== wanted) return [`Случай: ${what}.`, `Функция вернула ${JSON.stringify(got)}, а нужно ${wanted}.`];
        }
        return [];
      },
      right: [
        () => "export function foundInTop3(results: Result[]): number {\n  let found = 0;\n  for (const { phrase, pieces } of results) {\n    if (pieces.slice(0, 3).join('\\n').includes(phrase)) found += 1;\n  }\n  return found;\n}",
        () => "export function foundInTop3(results: Result[]): number {\n  return results.filter(({ phrase, pieces }) => {\n    const place = pieces.findIndex((piece) => piece.includes(phrase));\n    return place >= 0 && place < 3;\n  }).length;\n}",
      ],
      wrong: [
        swap([".slice(0, 3)", ""]),
        swap([".slice(0, 3)", ".slice(0, 1)"]),
        swap([".slice(0, 3)", ".slice(0, 4)"]),
        swap([".some((piece) => piece.includes(phrase))", ".every((piece) => piece.includes(phrase))"]),
        () => "export function foundInTop3(results: Result[]): number {\n  return results.flatMap(({ phrase, pieces }) => pieces.slice(0, 3).filter((piece) => piece.includes(phrase))).length;\n}",
        swap([".length;", ".length / results.length;"]),
      ],
    },
    {
      file: "indexer.ts",
      async probe(world) {
        const { fake, get, dir } = world;
        const first = await refresh(world);
        /** Сервер отвечает, сколько кусков добавил и убрал. */
        const miscounted = ({ body }, what, added, removed) =>
          body?.added === added && body?.removed === removed ? null : [what, `Функция вернула ${JSON.stringify(body)}, а нужно ${JSON.stringify({ added, removed })}. По этим числам в журнале видно, что поменялось.`];
        if (first.status !== 200) return [`Индекс не построился: сервер ответил кодом ${first.status}.`];
        const again = async (what) => {
          fake.embeds.length = 0;
          const { status, body } = await refresh(world);
          return { what, status, body, texts: embedded(fake) };
        };
        const find = async (question) => (await get(`/search?q=${encodeURIComponent(question)}`)).body.map(({ text }) => text).join("\n");

        const calm = await again();
        if (calm.texts.length > 0) return [`Файлы не менялись, а сервер заново посчитал векторы для ${count(calm.texts.length, "куска", "кусков", "кусков")}. Это лишняя работа для модели.`];
        const idle = miscounted(calm, "Файлы не менялись.", 0, 0);
        if (idle) return idle;
        const { readFileSync } = await import("node:fs");
        const rules = readFileSync(`${dir}/rules/tenants.md`, "utf8");
        world.write({ "rules/tenants.md": rules.replace("в течение 5 рабочих дней. Если", "в течение 8 рабочих дней. Если") });
        const changed = await again();
        const seen = await find("залог вернётся после выезда и осмотра квартиры деньги возвращаются на карту");
        if (!seen.includes("в течение 8 рабочих дней. Если")) return ["В правиле о залоге заменили 5 дней на 8, а поиск всё ещё находит старый текст или не находит его вовсе."];
        if (seen.includes("в течение 5 рабочих дней. Если")) return ["В правиле о залоге заменили 5 дней на 8. Новый кусок в индексе есть, но и старый остался: помощник увидит оба срока."];
        if (changed.texts.length !== 1) return [`Изменился один кусок, а сервер заново посчитал векторы для ${changed.texts.length}. Модель сделала лишнюю работу.`];
        const counted = miscounted(changed, "В одном правиле изменили число: новый кусок добавлен, старый убран.", 1, 1);
        if (counted) return counted;

        world.remove("rules/houses.md");
        const removed = await again();
        if (/лежат в ячейке у лифта/.test(await find("ключи от квартиры лежат в ячейке у лифта, дом ЖК Сосны"))) return ["Файл houses.md удалили, а его куски остались в индексе: помощник отвечает по правилам, которых больше нет."];
        if (removed.texts.length > 0) return [`Файл удалили, новых текстов нет, а сервер посчитал векторы для ${removed.texts.length}.`];
        if (removed.body?.added !== 0 || !(removed.body?.removed > 1)) return ["Файл houses.md удалили.", `Функция вернула ${JSON.stringify(removed.body)}: added должно быть 0, а removed — столько, сколько в файле было кусков.`];

        // Модель упала посреди обновления: старый индекс должен остаться целым, а следующая попытка — всё исправить.
        world.write({ "rules/tenants.md": rules.replace("в течение 5 рабочих дней. Если", "в течение 9 рабочих дней. Если") });
        fake.embedFails = true;
        await again();
        fake.embedFails = false;
        if (!(await find("залог вернётся после выезда и осмотра квартиры деньги возвращаются на карту")).includes("рабочих дней. Если")) return ["Модель упала во время обновления, и правило о залоге пропало из индекса: старый кусок удалён раньше, чем готов новый."];
        await again();
        if (!(await find("залог вернётся после выезда и осмотра квартиры деньги возвращаются на карту")).includes("в течение 9 рабочих дней. Если")) return ["Модель упала во время обновления и поднялась. Повторное обновление должно было дописать новый текст, а его в индексе нет."];
        return [];
      },
      right: [
        swap(["  const fresh = wanted.filter((piece) => !saved.some((old) => old.hash === piece.hash));", "  const known = new Set(saved.map(({ hash }) => hash));\n  const fresh = wanted.filter(({ hash }) => !known.has(hash));"], ["  if (fresh.length > 0) savePieces(fresh, await vectorsOf(fresh));", "  const vectors = fresh.length > 0 ? await vectorsOf(fresh) : [];\n  savePieces(fresh, vectors);"]),
        swap(["!saved.some((old) => old.hash === piece.hash)", "!saved.some((old) => old.text === piece.text && old.owner === piece.owner)"]),
      ],
      wrong: [
        () => "export async function refreshIndex(): Promise<Changes> {\n  const wanted = collectPieces();\n  const vectors = await vectorsOf(wanted);\n  const saved = allPieces();\n  removePieces(saved.map(({ id }) => id));\n  savePieces(wanted, vectors);\n  return { added: wanted.length, removed: saved.length };\n}",
        swap(["  removePieces(gone.map(({ id }) => id));\n", ""]),
        swap(["  return { added: fresh.length, removed: gone.length };\n", ""]),
        swap(["added: fresh.length", "added: wanted.length"]),
        swap(["  if (fresh.length > 0) savePieces(fresh, await vectorsOf(fresh));\n  removePieces(gone.map(({ id }) => id));\n", "  removePieces(gone.map(({ id }) => id));\n  if (fresh.length > 0) savePieces(fresh, await vectorsOf(fresh));\n"]),
        swap(["old.hash === piece.hash));\n  const gone", "old.text.length === piece.text.length));\n  const gone"]),
        swap(["  const wanted = collectPieces();\n  const saved = allPieces();\n", "  const wanted = collectPieces();\n  const saved = allPieces();\n  if (saved.length === wanted.length) return { added: 0, removed: 0 };\n"]),
      ],
    },
    {
      file: "chunks.ts",
      start: false,
      async probe(world) {
        const { fake, write, remove, dir } = world;
        const { readdirSync } = await import("node:fs");
        for (const name of readdirSync(`${dir}/rules`)) remove(`rules/${name}`);
        write({ ...RULES, "contracts.json": "[]" });
        await world.start();
        const { status } = await refresh(world);
        if (status !== 200) return [`Индекс не построился: сервер ответил кодом ${status}.`];
        const pieces = embedded(fake);
        const flat = (text) => text.replace(/\s+/g, " ").trim();
        const sections = Object.values(RULES).flatMap((text) => {
          const [title, ...parts] = text.split("\n## ");
          return parts.map((part) => ({ title: title.slice(2).trim(), head: part.split("\n")[0], body: flat(part.slice(part.indexOf("\n"))) }));
        });
        for (const { title, head, body } of sections) {
          const whole = pieces.find((piece) => flat(piece).includes(body));
          if (!whole) {
            const part = pieces.find((piece) => flat(piece).includes(body.slice(0, 30)));
            return [`Раздел «${head}» из файла «${title}» не лежит целиком ни в одном куске.`, part ? `Ближайший кусок: ${short(part, 160)}` : "Начала этого раздела нет ни в одном куске."];
          }
          if (!whole.includes(head)) return [`В куске нет заголовка «${head}», он начинается так: ${short(whole)}`];
          if (!whole.includes(title)) return [`Кусок ${short(whole)}`, `Из него не видно, о чём весь файл: названия «${title}» в нём нет.`];
          const other = sections.find((section) => section.body !== body && flat(whole).includes(section.body));
          if (other) return [`В одном куске лежат сразу два раздела: «${head}» и «${other.head}».`];
        }
        const extra = pieces.find((piece) => !sections.some(({ body }) => flat(piece).includes(body)));
        if (extra !== undefined) return [`Лишний кусок: ${short(extra) || "пустой"}. В нём нет текста ни одного правила, а место в первой тройке он займёт.`];
        if (pieces.length !== sections.length) return [`Разделов ${sections.length}, а кусков ${pieces.length}.`];
        return [];
      },
      right: [
        () => "export function splitRules(text: string): string[] {\n  const parts = text.split(/\\n(?=## )/);\n  const title = parts[0].trim();\n  return parts.slice(1).map((part) => `${title}\\n\\n${part}`);\n}",
        () => "export function splitRules(text: string): string[] {\n  const pieces: string[] = [];\n  let title = '';\n  for (const line of text.split('\\n')) {\n    if (line.startsWith('# ')) title = line.slice(2);\n    else if (line.startsWith('## ')) pieces.push(`${title}. ${line.slice(3)}`);\n    else if (pieces.length > 0) pieces[pieces.length - 1] += `\\n${line}`;\n  }\n  return pieces;\n}",
      ],
      wrong: [
        swap(["`${title.replace('# ', '').trim()} → ${section.trim()}`", "section.trim()"]),
        swap(["  const [title, ...sections] = text.split('\\n## ');\n  return sections", "  const sections = text.split('\\n## ');\n  const title = sections[0];\n  return sections"]),
        swap(["return sections.map", "return sections.slice(0, -1).map"]),
        swap(["${section.trim()}`", "${section.split('\\n\\n')[1]}`"]),
        swap(["${section.trim()}`", "${section.split('\\n\\n').slice(0, 2).join(' ')}`"]),
        () => "export function splitRules(text: string): string[] {\n  const [title, ...sections] = text.split('\\n## ');\n  return sections.flatMap((section) => section.split('\\n\\n').map((part) => `${title} → ${part}`));\n}",
        () => "export function splitRules(text: string): string[] {\n  return [text];\n}",
        swap(["${section.trim()}`", "${section.trim().slice(section.indexOf('\\n')).trim()}`"]),
      ],
    },
    {
      file: "search.ts",
      start: false,
      async probe(world) {
        const { fake, write, post, get } = world;
        const mine = contract(1500, "lida", "Лида Орлова", 77_700);
        write({ "contracts.json": JSON.stringify([...strangers.slice(0, 20), mine, ...strangers.slice(20), contract(1501, "timur", "Тимур Саматов", 88_800)]) });
        fake.chat = () => ({ json: { section: 1, quote: "залог", answer: "Залог 77 700 ₽." } });
        await world.start();
        await refresh(world);
        const sent = async (question, key) => {
          const { status } = await post("/ask", { question }, { headers: key ? { authorization: `Bearer ${key}` } : {}, timeout: 10_000 });
          return { status, prompt: fake.chats.at(-1)?.messages.map(({ content }) => content).join("\n") ?? "" };
        };
        const foreign = (prompt, own) => [...prompt.matchAll(/Договор № (\d+)\. Жилец — ([^.]+)\./g)].find(([, number]) => Number(number) !== own);
        const question = "Какая у меня плата в месяц и залог по договору жилец Орлова?";
        for (const [key, name, own] of [["key-lida", "Лида Орлова", 1500], ["key-timur", "Тимур Саматов", 1501], [null, "человек без ключа", null]]) {
          const { status, prompt } = await sent(question, key);
          if (status !== 200) return [`Спрашивает ${name}. Сервер ответил кодом ${status}.`];
          const leak = foreign(prompt, own);
          if (leak) return [`Спрашивает ${name}. В промпт, который ушёл в модель, попал чужой договор № ${leak[1]}, жилец — ${leak[2]}.`];
          if (own && !prompt.includes(`Договор № ${own}`)) {
            const { body: found } = await get(`/search?q=${encodeURIComponent(question)}`, { headers: { authorization: `Bearer ${key}` } });
            return [`Спрашивает ${name}. Чужих договоров в промпте нет, но и своего, № ${own}, нет.`,
              found.length < 3 ? `Поиск вернул кусков: ${found.length}, а просили три. Так бывает, если отсеивать уже после выбора лучших: их места заняли чужие.` : "Три куска поиск вернул, и все они общие. Проверьте условие: у своего договора owner равен user.id."];
          }
        }
        const { prompt } = await sent("Дверь подъезда открывается кодом из приложения, где лежат ключи от квартиры?", "key-lida");
        if (!prompt.includes("ключи от квартиры лежат в ячейке у лифта")) return ["Вопрос был об общих правилах, а нужный раздел в модель не попал. Общие правила должны быть видны всем."];
        const { body } = await get(`/search?q=${encodeURIComponent(question)}`, { headers: { authorization: "Bearer key-lida" } });
        if (body.length !== 3) return [`Проверка попросила три куска, а поиск вернул ${body.length}.`];
        return [];
      },
      right: [
        swap(["piece.owner === null || piece.owner === user.id", "[null, user.id].includes(piece.owner)"]),
        swap(["    .filter((piece) => piece.owner === null || piece.owner === user.id)\n    .map", "    .map"], [".sort((a, b) => b.score - a.score)\n", ".sort((a, b) => b.score - a.score)\n    .filter(({ owner }) => !owner || owner === user.id)\n"]),
      ],
      wrong: [
        swap(["    .filter((piece) => piece.owner === null || piece.owner === user.id)\n    .map", "    .map"], [".slice(0, limit)", ".slice(0, limit)\n    .filter((piece) => piece.owner === null || piece.owner === user.id)"]),
        swap(["    .filter((piece) => piece.owner === null || piece.owner === user.id)\n    .map", "    .map"], [".slice(0, limit)", ".slice(0, 50)\n    .filter((piece) => piece.owner === null || piece.owner === user.id)\n    .slice(0, limit)"]),
        swap(["piece.owner === null || piece.owner === user.id", "piece.owner === null"]),
        swap(["piece.owner === user.id", "piece.owner === user.name"]),
        swap(["piece.owner === null || piece.owner === user.id", "piece.owner === user.id"]),
        swap(["piece.owner === null || piece.owner === user.id", "piece.owner === null || user.id !== 'guest'"]),
        swap(["piece.owner === null || piece.owner === user.id", "piece.owner === null || piece.text.includes(user.name.split(' ')[0]) || user.id === 'guest'"]),
      ],
    },
  ],
  // Готовый код: ученик его не пишет, а самопроверка смотрит.
  wiring: [
    {
      name: "модель векторов молчит — человек получает запасной ответ в срок",
      env: { MODEL_TIMEOUT_MS: 1000 },
      async probe(world) {
        await world.post("/index/refresh", {}, { timeout: 10_000 });
        world.fake.embedHangs = true;
        const { body } = await world.post("/ask", { question: "Когда вернут залог?" });
        return body?.human ? [] : [`Пришло: ${JSON.stringify(body)}`];
      },
    },
    {
      name: "модель векторов молчит с самого запуска — человек всё равно получает ответ",
      env: { MODEL_TIMEOUT_MS: 1000 },
      start: false,
      async probe(world) {
        world.fake.embedHangs = true;
        await world.start();
        const { body } = await world.post("/ask", { question: "Когда вернут залог?" });
        return body?.human ? [] : [`Пришло: ${JSON.stringify(body)}`];
      },
    },
  ],
};
