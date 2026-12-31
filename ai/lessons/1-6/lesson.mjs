import { readFileSync } from "node:fs";
import { swap } from "../swap.mjs";

const call = (day, feature, ms, outcome) => ({ day, feature, ms, outcome });
const many = (n, ...rest) => Array.from({ length: n }, () => call(...rest));
const A = "ответ жильцу";
const B = "ночная смена";
const row = (day, feature, calls, seconds, humanShare) => ({ day, feature, calls, seconds, humanShare });
const key = ({ day, feature }) => `${day}, ${feature}`;

async function probeReport({ module }) {
  const { dailyReport } = await module("report.ts");
  const cases = [
    ["один день, одна работа: 6 ответов по 10 секунд и 2 вопроса ушли человеку по 5", [...many(6, "2028-11-01", A, 10_000, "answered"), ...many(2, "2028-11-01", A, 5000, "human")], [row("2028-11-01", A, 8, 70, 25)]],
    ["два дня и две работы вперемешку", [call("2028-11-02", A, 4000, "answered"), call("2028-11-01", B, 30_000, "human"), call("2028-11-02", B, 20_000, "answered"), call("2028-11-01", A, 6000, "human"), call("2028-11-02", A, 8000, "human")],
      [row("2028-11-01", B, 1, 30, 100), row("2028-11-01", A, 1, 6, 100), row("2028-11-02", A, 2, 12, 50), row("2028-11-02", B, 1, 20, 0)]],
    ["из 10 работ 6 жилец не дождался, из остальных 4 одна ушла человеку", [...many(6, "2028-11-03", A, 5000, "cancelled"), ...many(3, "2028-11-03", A, 10_000, "answered"), call("2028-11-03", A, 10_000, "human")], [row("2028-11-03", A, 10, 70, 25)]],
    ["за день не закончена ни одна работа", many(3, "2028-11-04", A, 7000, "cancelled"), [row("2028-11-04", A, 3, 21, null)]],
    ["из трёх работ одна ушла человеку", [...many(2, "2028-11-06", A, 4000, "answered"), call("2028-11-06", A, 4000, "human")], [row("2028-11-06", A, 3, 12, 33)]],
    ["короткие работы: 5 раз по 300 миллисекунд", many(5, "2028-11-05", A, 300, "answered"), [row("2028-11-05", A, 5, 2, 0)]],
    ["журнал пуст", [], []],
  ];
  for (const [what, calls, wanted] of cases) {
    let got;
    try {
      got = dailyReport(calls);
    } catch (error) {
      return [`Случай: ${what}. Функция упала: ${error.message}`];
    }
    if (!Array.isArray(got)) return [`Случай: ${what}. Функция вернула не массив: ${JSON.stringify(got)}`];
    if (got.length !== wanted.length) return [`Случай: ${what}.`, `Строк в сводке: ${got.length}, а нужно ${wanted.length}. Есть: ${got.map(key).join("; ") || "ничего"}.`];
    for (const line of wanted) {
      const mine = got.find((other) => key(other) === key(line));
      if (!mine) return [`Случай: ${what}.`, `В сводке нет строки «${key(line)}». Есть: ${got.map(key).join("; ")}.`];
      for (const name of ["calls", "seconds", "humanShare"]) {
        if (Number.isNaN(mine[name])) return [`Случай: ${what}.`, `Строка «${key(line)}»: ${name} вышло NaN, а нужно ${line[name]}.`];
        // Округление у каждого своё, важна сама величина.
        const close = line[name] === null || mine[name] === null ? mine[name] === line[name] : Math.abs(mine[name] - line[name]) < 1;
        if (close && line[name] !== null && !Number.isInteger(mine[name])) return [`Случай: ${what}.`, `Строка «${key(line)}»: ${name} вышло ${mine[name]}, а нужно целое число.`];
        if (!close) return [`Случай: ${what}.`, `Строка «${key(line)}»: ${name} вышло ${mine[name]}, а нужно ${line[name]}.`];
      }
    }
  }
  return [];
}

const TEXT = "Сдаю двушку 54 м², 3 этаж из 9, 45 тысяч в месяц. С животными можно.";
const GOOD = { rooms: 2, area: 54, floor: 3, floors: 9, price: 45_000, pets: "yes" };
const SMALL = "qwen3:0.6b";
const BIG = "qwen3:1.7b";

async function probeRoute({ fake, post }) {
  const ok = { json: GOOD };
  const invented = { json: { ...GOOD, area: 77 } };
  const empty = { json: { rooms: null, area: null, floor: null, floors: null, price: null, pets: "unknown" } };
  const broken = { status: 500 };
  const cut = { text: '{"rooms": 2, "are' };
  const cases = [
    ["маленькая модель справилась", ok, ok, [SMALL], SMALL],
    ["маленькая выдумала площадь, большая справилась", invented, ok, [SMALL, BIG], BIG],
    ["маленькая не нашла ни комнат, ни цены, большая справилась", empty, ok, [SMALL, BIG], BIG],
    ["маленькая сломалась, большая справилась", broken, ok, [SMALL, BIG], BIG],
    ["маленькая прислала оборванный JSON, большая справилась", cut, ok, [SMALL, BIG], BIG],
    ["обе выдумали площадь", invented, invented, [SMALL, BIG], null],
    ["маленькая выдумала площадь, большая сломалась", invented, broken, [SMALL, BIG], null],
  ];
  for (const [what, small, big, models, by] of cases) {
    fake.chats.length = 0;
    fake.chat = ({ model }) => (model === SMALL ? small : big);
    const { status, body } = await post("/listings/parse", { text: TEXT });
    const asked = fake.chats.map(({ model }) => model);
    const about = `Случай: ${what}.`;
    if (status !== 200) return [about, `Сервер ответил кодом ${status}: разбор упал с ошибкой.`, `Спросили модели: ${asked.join(", ") || "ни одной"}.`];
    if (asked.join() !== models.join()) return [about, `Спросили модели: ${asked.join(", ") || "ни одной"}. А нужно: ${models.join(", ")}.`];
    if (by === null && !body.human) return [about, `Никто не справился, а человека не позвали: ${JSON.stringify(body)}`];
    if (by !== null && body.human) return [about, `Разбор верный, а сервер позвал человека: ${JSON.stringify(body)}`];
    if (by !== null && (body.listing?.area !== 54 || body.model !== by)) return [about, `Нужен разбор модели ${by} с площадью 54, а вышло: ${JSON.stringify(body)}`];
  }
  return [];
}

async function probeCache(world) {
  const { fake, post, dir } = world;
  const QUESTION = "Сколько жилец платит за квартиру в месяц?";
  const ask = async (who, question = QUESTION) => (await post("/ask", { question }, { headers: who ? { authorization: `Bearer key-${who}` } : {}, timeout: 10_000 })).body;
  // Модель отвечает по договору, который ей дали; у гостя договора нет.
  const honest = ({ last }) => {
    const sections = last.split(/(?:^|\n\n)Раздел \d+\. /).slice(1);
    const at = sections.findIndex((text) => text.includes("Договор аренды №"));
    const text = sections[Math.max(at, 0)];
    const line = text.split("\n").map((part) => part.trim()).find((part) => (at < 0 ? part.length > 40 : part.startsWith("Сколько жилец платит")));
    return { json: { section: Math.max(at, 0) + 1, quote: line.slice(0, 150), answer: at < 0 ? "Плата указана в договоре." : line } };
  };
  fake.chat = () => ({ status: 500 });
  const lost = await ask("lida");
  if (!lost.human) return ["Модель сломалась, вопрос Лиды должен уйти человеку.", `А пришло: ${JSON.stringify(lost)}`];
  fake.chat = honest;
  const first = await ask("lida");
  if (first.human) return ["Модель сломалась на вопросе Лиды, потом её починили. Лида спросила снова.", `Ей опять ответили: «${first.answer}». Неудачу запомнили как ответ.`];
  if (!/42 000/.test(first.answer)) return ["Лида спросила про свою плату, 42 000 ₽.", `Пришло: ${first.answer}`];
  let calls = fake.chats.length;
  const second = await ask("lida");
  if (fake.chats.length !== calls) return ["Лида задала тот же вопрос второй раз, ничего не изменилось.", "Модель спросили снова. Готовый ответ не пригодился."];
  if (second.answer !== first.answer) return ["Лида задала тот же вопрос второй раз.", `Ответ другой: ${second.answer}`];
  const other = await ask("timur");
  if (!/58 000/.test(other.answer)) return ["Тимур задал тот же вопрос. Его плата — 58 000 ₽.", `Ему ответили: «${other.answer}». Это ответ для Лиды.`];
  const guest = await ask(null);
  if (/42 000|58 000/.test(guest.answer)) return ["Тот же вопрос задал человек, который не вошёл на сайт.", `Ему ответили: «${guest.answer}». Это чужой договор.`];
  calls = fake.chats.length;
  await ask("lida");
  await ask("timur");
  if (fake.chats.length !== calls) return ["Лида и Тимур спросили снова.", "Модель спросили ещё раз: ответы вытесняют друг друга."];
  await ask("lida", "Сколько жилец платит за квартиру в месяц и до какого числа договор?");
  if (fake.chats.length === calls) return ["Лида задала другой вопрос, начинается он так же.", "Модель не спросили, пришёл ответ на прошлый."];

  const contracts = readFileSync(`${dir}/contracts.json`, "utf8");
  world.write({ "contracts.json": contracts.replace("42 000 ₽ в месяц", "45 000 ₽ в месяц") });
  await post("/index/refresh");
  const changed = await ask("lida");
  if (!/45 000/.test(changed.answer)) return ["Лида продлила договор, плата теперь 45 000 ₽. Она снова спросила, сколько платит.", `Ей ответили: «${changed.answer}». Это старый ответ.`];
  return [];
}

export default {
  title: "Счёт за модель",
  tasks: [
    {
      file: "report.ts",
      start: false,
      probe: probeReport,
      right: [
        () => "export function dailyReport(calls: ModelCall[]): DayReport[] {\n  const rows = new Map<string, DayReport & { ms: number; finished: number; human: number }>();\n  for (const { day, feature, ms, outcome } of calls) {\n    const row = rows.get(day + feature) ?? { day, feature, calls: 0, seconds: 0, humanShare: null, ms: 0, finished: 0, human: 0 };\n    row.calls += 1;\n    row.ms += ms;\n    if (outcome !== 'cancelled') row.finished += 1;\n    if (outcome === 'human') row.human += 1;\n    rows.set(day + feature, row);\n  }\n  return [...rows.values()].map((row) => ({ ...row, seconds: Math.round(row.ms / 1000), humanShare: row.finished ? Math.floor((row.human / row.finished) * 100) : null }));\n}",
      ],
      wrong: [
        swap(["seconds: Math.round(group.reduce", "seconds: Math.round(finished.reduce"]),
        swap(["(human / finished.length) * 100", "(human / group.length) * 100"]),
        swap(["Math.round((human / finished.length) * 100)", "(human / finished.length) * 100"]),
        swap(["finished.length === 0 ? null : ", ""]),
        swap(["`${day} ${feature}`", "day"]),
        swap(["`${day} ${feature}`", "feature"]),
        swap(["sum + ms, 0) / 1000", "sum + Math.round(ms / 1000), 0)"]),
      ],
    },
    {
      file: "route.ts",
      probe: probeRoute,
      right: [
        () => "export async function parseByRoute(text: string): Promise<Routed> {\n  const attempt = async (model: string) => {\n    const checked = await parseListing(text, model).catch(() => null);\n    return checked && troubleWith(checked) === null ? { ...checked, model, human: false } : null;\n  };\n  return (await attempt(settings.smallModel)) ?? (await attempt(settings.model)) ?? { human: true };\n}",
      ],
      wrong: [
        swap(["[settings.smallModel, settings.model]", "[settings.model]"]),
        swap(["[settings.smallModel, settings.model]", "[settings.smallModel]"]),
        swap(["[settings.smallModel, settings.model]", "[settings.model, settings.smallModel]"]),
        swap(["const trouble = troubleWith(checked);", "const trouble = checked.doubts.length > 0;"]),
        swap(["      console.error(`${model} не ответила:`, error);", "      throw error;"]),
        swap(["  return { human: true };", "  return { ...(await parseListing(text, settings.model)), model: settings.model, human: false };"]),
        () => "export async function parseByRoute(text: string): Promise<Routed> {\n  const [small, big] = await Promise.all([settings.smallModel, settings.model].map((model) => parseListing(text, model).catch(() => null)));\n  if (small && !troubleWith(small)) return { ...small, model: settings.smallModel, human: false };\n  if (big && !troubleWith(big)) return { ...big, model: settings.model, human: false };\n  return { human: true };\n}",
        () => "export async function parseByRoute(text: string): Promise<Routed> {\n  const model = text.length < 100 ? settings.smallModel : settings.model;\n  const checked = await parseListing(text, model);\n  return { ...checked, model, human: troubleWith(checked) !== null };\n}",
      ],
    },
    {
      file: "cache.ts",
      probe: probeCache,
      right: [
        swap(["JSON.stringify([question, user.id, rulesVersion()])", "`${user.id}|${rulesVersion()}|${question}`"]),
        swap(["  if (!fresh.human) cache.set(key, fresh);\n  return fresh;", "  if (fresh.human) return fresh;\n  cache.set(key, fresh);\n  return fresh;"]),
      ],
      wrong: [
        swap(["user.id, ", ""]),
        swap(["[question, user.id", "[question.slice(0, 20), user.id"]),
        swap([", rulesVersion()", ""]),
        swap(["if (!fresh.human) ", ""]),
        swap(["  if (saved) return saved;\n", ""]),
        swap(["[question, user.id, rulesVersion()]", "[user.id, rulesVersion()]"]),
        swap(["  if (!fresh.human) cache.set", "  cache.clear();\n  if (!fresh.human) cache.set"]),
      ],
    },
  ],
  // Готовый код: ученик его не пишет, а самопроверка смотрит.
  wiring: [
    {
      name: "ответ из кэша в журнал не попадает: модель не работала",
      async probe(world) {
        world.fake.chat = ({ last }) => ({ json: { section: 1, quote: /Раздел 1\. .*? → .*?\n\n(.{40,150}?\.)/s.exec(last)[1], answer: "Да." } });
        const today = async () => (await world.get("/bill")).body.days.filter(({ day }) => day === new Date().toISOString().slice(0, 10)).map(({ calls }) => calls).join();
        for (let i = 0; i < 3; i += 1) await world.post("/ask", { question: "Когда вернут залог?" }, { timeout: 10_000 });
        const seen = await today();
        return seen === "1" ? [] : [`Вопросов три, модель отвечала один раз, а в журнале за сегодня: ${seen || "пусто"}`];
      },
    },
  ],
};
