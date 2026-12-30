import { until } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

const KEYS = "ключи от квартиры лежат в ячейке у лифта";
const TRUE_KEYS = { quote: "Дверь подъезда открывается кодом из приложения, ключи от квартиры лежат в ячейке у лифта.", answer: "Ключи лежат в ячейке у лифта." };
const letter = (chars) => `${"Мы с сестрой переезжаем и хотим рассказать всё по порядку. ".repeat(Math.ceil(chars / 59))}Дом — ЖК «Сосны». Где взять ключи?`;

/** Играет модель, которая видит только то, что осталось от вопроса после обрезки. */
const reader = ({ messages, seen }) =>
  seen.includes(messages[0].content.slice(0, 150)) && seen.includes(KEYS)
    ? { json: TRUE_KEYS }
    : { json: { quote: null, answer: "Ключи выдаёт консьерж до девяти вечера." } };

const describe = ({ status, body }) => (status === 200 ? (body.human ? `передал письмо человеку: «${body.answer}»` : `ответил: «${body.answer}»`) : status ? `ответил кодом ${status}` : "не ответил");

/** Заполняет схему, как это делает настоящая модель: разрешили только число — напишет число, даже если его не было. */
function fill(schema, truth) {
  if (schema.anyOf || schema.oneOf) {
    const options = schema.anyOf ?? schema.oneOf;
    return fill(options.find((option) => (truth === null ? option.type === "null" : option.type !== "null")) ?? options[0], truth);
  }
  if (schema.enum) return schema.enum.includes(truth) ? truth : schema.enum[0];
  const types = [schema.type].flat();
  if (truth === null) return types.includes("null") ? null : types.includes("string") ? "не указано" : 1;
  if (typeof truth === "string") return types.includes("boolean") ? truth === "yes" : truth;
  if (types.includes("number")) return truth;
  if (types.includes("integer")) return Math.trunc(truth);
  return `${truth}`;
}

/** Разрешает ли схема такое значение. */
function allows(schema, value) {
  const options = schema.anyOf ?? schema.oneOf;
  if (options) return options.some((option) => allows(option, value));
  if (schema.enum) return schema.enum.includes(value);
  if ("const" in schema) return schema.const === value;
  const types = [schema.type].flat();
  if (value === null) return types.includes("null");
  if (typeof value === "string") return types.includes("string");
  return types.includes("number") || (types.includes("integer") && Number.isInteger(value));
}
/** Чего схема разрешать не должна. */
const ALIEN = [["pets", "собака", "Программа ждёт yes, no или unknown"], ["pets", null, "Для «не сказано» у pets есть unknown"], ["rooms", 2.5, "Число комнат целое"], ["floor", 3.5, "Этаж целый"]];

const LISTINGS = [
  ["Сдаю двушку 54,5 м², 3 этаж из 9, 45000 в месяц. С животными можно.", { rooms: 2, area: 54.5, floor: 3, floors: 9, price: 45000, pets: "yes" }],
  ["Уютная однокомнатная у метро, 32000 плюс счётчики. Звоните после шести!", { rooms: 1, area: null, floor: null, floors: null, price: 32000, pets: "unknown" }],
  ["Сдам на длительный срок, 78 кв. м, пятиэтажка. Кошек и собак не берём. Цена по телефону.", { rooms: null, area: 78, floor: null, floors: 5, price: null, pets: "no" }],
];

const show = (value) => (value === undefined ? "нет такого поля" : JSON.stringify(value));

export default {
  title: "Модель у себя",
  tasks: [
    {
      file: "model.ts",
      env: { MODEL_WINDOW: 6000 },
      async probe({ fake, post }) {
        fake.chat = reader;
        const short = await post("/ask", { question: "Дом — ЖК «Сосны». Где взять ключи?" });
        if (short.body?.answer !== TRUE_KEYS.answer) return [`На короткий вопрос сервер ${describe(short)}. Раньше это работало.`];
        const long = await post("/ask", { question: letter(8000) });
        const seen = fake.chats.at(-1);
        if (long.body?.human) return [`Проверка поставила в настройках окно 6000. Письмо с правилами — это около 4 с половиной тысяч токенов, оно помещается. А сервер ${describe(long)}`];
        if (long.body?.answer !== TRUE_KEYS.answer) return [
          `На длинное письмо сервер ${describe(long)}`,
          ...(seen?.cut ? [`До модели дошло только ${seen.tokens} токенов: начало с инструкцией и правилами Ollama отрезала. Окно в запросе: ${seen.options?.num_ctx ?? "не указано, значит 4096"}.`] : []),
        ];
        const huge = await post("/ask", { question: letter(60_000) });
        const last = fake.chats.at(-1);
        if (huge.body?.human && last?.options?.num_ctx !== 6000) return [`Проверка поставила в настройках окно 6000, а в запросе ушло ${last?.options?.num_ctx ?? "пустое"}. Окно должно браться из настроек: там его и будут менять.`];
        if (huge.body?.human) return [];
        return [
          `Письмо на 60 тысяч знаков в окно на 6 тысяч токенов не помещается. Проверка ждала, что его передадут человеку, а сервер ${describe(huge)}`,
          ...(last?.cut ? ["Ollama снова обрезала вопрос и ничего не сказала: в запросе нет запрета."] : last?.options?.num_ctx > 6000 ? [`В настройках окно 6000, а в запросе ушло ${last.options.num_ctx}.`] : []),
        ];
      },
      right: [swap(["num_ctx: settings.window", "num_ctx: Math.floor(settings.window)"])],
      wrong: [
        swap(["    truncate: false,\n", ""]),
        swap(["num_ctx: settings.window", "num_ctx: 2048"]),
        swap(["      num_ctx: settings.window,\n", ""], ["truncate: false", "truncate: true"]),
        swap(["num_ctx: settings.window", "num_ctx: 100_000"]),
        swap(["num_ctx: settings.window", "num_ctx: 8192"]),
        swap(["    truncate: false,\n    options: {", "    num_ctx: settings.window,\n    truncate: false,\n    options: {"], ["      num_ctx: settings.window,\n      temp", "      temp"]),
        swap(["truncate: false", "truncate: true"]),
      ],
    },
    {
      file: "listing.ts",
      async probe({ fake, post }) {
        for (const [text, truth] of LISTINGS) {
          fake.chat = ({ format }) => {
            if (!format) return { text: `Вот что я понял из объявления: комнат — ${truth.rooms ?? "не сказано"}, цена — ${truth.price ?? "не сказана"}.` };
            if (format === "json") return { json: { комнаты: truth.rooms, цена: truth.price } };
            const names = Object.keys(format.properties ?? {});
            return { json: Object.fromEntries(names.filter((name) => format.required?.includes(name)).map((name) => [name, fill(format.properties[name], truth[name])])) };
          };
          const { status, body } = await post("/listings/parse", { text });
          if (status !== 200) return [`Объявление: «${text}»`, fake.chats.at(-1)?.format ? `Сервер ответил кодом ${status}.` : `Сервер ответил кодом ${status}: схемы в запросе не было, и модель прислала рассказ вместо JSON.`];
          const wrong = Object.keys(truth).filter((name) => body.listing?.[name] !== truth[name]);
          if (wrong.length > 0) return [`Объявление: «${text}»`, ...wrong.map((name) => `${name}: пришло ${show(body.listing?.[name])}, а нужно ${show(truth[name])}.`),
            ...(wrong.some((name) => truth[name] === null && body.listing?.[name] !== undefined) ? ["В объявлении этого нет, но схема не разрешила модели так и сказать."] : []),
            ...(wrong.some((name) => body.listing?.[name] === undefined) ? ["Поля нет в ответе, если его нет в схеме или в списке required: модель вправе его пропустить."] : [])];
        }
        const { properties } = fake.chats.at(-1).format;
        for (const [name, value, why] of ALIEN) if (allows(properties[name], value)) return [`Схема разрешает модели написать ${name}: ${show(value)}. ${why}, а лишнее схема должна запрещать.`];
        return [];
      },
      right: [
        swap(["area: { type: ['number', 'null'] }", "area: { anyOf: [{ type: 'number' }, { type: 'null' }] }"]),
        swap(["pets: { enum: ['yes', 'no', 'unknown'] }", "pets: { type: 'string', enum: ['unknown', 'yes', 'no'] }"], ["  type: 'object',\n", "  type: 'object',\n  additionalProperties: false,\n"]),
      ],
      wrong: [
        () => "const LISTING_FORMAT: any = 'json';",
        swap(["floor: { type: ['integer', 'null'] }", "floor: { type: 'integer' }"]),
        swap(["area: { type: ['number', 'null'] }", "area: { type: ['integer', 'null'] }"]),
        swap(["rooms: { type: ['integer', 'null'] }", "rooms: { type: 'string' }"]),
        swap(["  required: ['rooms', 'area', 'floor', 'floors', 'price', 'pets'],\n", ""]),
        swap(["enum: ['yes', 'no', 'unknown']", "enum: ['yes', 'no']"]),
        swap(["pets: { enum: ['yes', 'no', 'unknown'] }", "pets: { type: 'boolean' }"]),
        swap(["pets: { enum: ['yes', 'no', 'unknown'] }", "pets: { type: 'string' }"]),
        swap(["enum: ['yes', 'no', 'unknown']", "enum: ['yes', 'no', 'unknown', null]"]),
        swap(["rooms: { type: ['integer', 'null'] }", "rooms: { type: ['number', 'null'] }"]),
        swap(["    price: { type: ['integer', 'null'] },\n", ""]),
      ],
    },
    {
      file: "listing.ts",
      async probe({ fake, post }) {
        const good = { rooms: 2, area: 54, floor: 3, floors: 9, price: 45000, pets: "yes" };
        const cases = [
          ["Двушка 54 м², 3/9, 45 тыс.", good, good, []],
          ["Двушка 54,5 м², 3/9, 45 тыс.", { ...good, area: 54.5 }, { ...good, area: 54.5 }, []],
          ["Двушка, последний этаж, 9/9, 54 м², 45 тыс.", { ...good, floor: 9 }, { ...good, floor: 9 }, []],
          ["Двушка 54 м², пятый этаж, 45 тыс.", { ...good, floor: 5, floors: null }, { ...good, floor: 5, floors: null }, []],
          ["Двушка у метро, 3/9, 45 тыс.", { ...good, area: null }, { ...good, area: null }, []],
          ["Двушка у метро, 3/9, 45 тыс.", good, { ...good, area: null }, ["area"]],
          ["Уютная квартира у метро, 32000 плюс счётчики", { ...good, area: 32000, price: 32000 }, { ...good, area: null, price: 32000 }, ["area"]],
          ["Двушка 54 м², 3/9, 45 тыс.", { ...good, area: 4 }, { ...good, area: null }, ["area"]],
          ["Дом 500 м², 3/9, 45 тыс.", { ...good, area: 500 }, { ...good, area: 500 }, []],
          ["Дом 501 м², 3/9, 45 тыс.", { ...good, area: 501 }, { ...good, area: null }, ["area"]],
          ["Двушка 54 м², 45 тыс., 12 минут до метро, 9 этажей", { ...good, floor: 12 }, { ...good, floor: null, floors: null }, ["floor"]],
          ["Двушка у метро, 12 минут пешком, 9 этажей", { ...good, floor: 12 }, { ...good, area: null, floor: null, floors: null }, ["area", "floor"]],
        ];
        for (const [text, said, wanted, doubts] of cases) {
          fake.chat = () => ({ json: said });
          const { status, body } = await post("/listings/parse", { text });
          const title = [`Объявление: «${text}»`, `Модель ответила: ${JSON.stringify(said)}`];
          if (status !== 200) return [...title, `Сервер ответил кодом ${status}.`];
          const wrong = Object.keys(wanted).filter((name) => body.listing?.[name] !== wanted[name]);
          if (wrong.length > 0) return [...title, ...wrong.map((name) => `${name}: сервер отдал ${show(body.listing?.[name])}, а нужно ${show(wanted[name])}.`)];
          if (`${[...(body.doubts ?? [])].sort()}` !== `${doubts}`) return [...title, `Человеку на проверку (doubts) сервер отдал ${JSON.stringify(body.doubts)}, а нужно ${JSON.stringify(doubts)}.`];
        }
        return [];
      },
      right: [
        swap(["const checked = { ...listing };", "const checked = { ...listing };\n  const { area, floor, floors } = listing;"], ["listing.area !== null && (listing.area > 500 || !numbersIn(text).includes(listing.area))", "area && !(area <= 500 && new Set(numbersIn(text)).has(area))"], ["listing.floor !== null && listing.floors !== null && listing.floor > listing.floors", "floor && floors && floors < floor"]),
      ],
      wrong: [
        swap(["listing.area !== null && ", ""]),
        swap(["listing.area > 500 || ", ""]),
        swap(["listing.floors !== null && ", ""]),
        swap(["listing.floor > listing.floors", "listing.floor >= listing.floors"]),
        swap(["!numbersIn(text).includes(listing.area)", "!text.includes(String(listing.area))"]),
        swap(["!numbersIn(text).includes(listing.area)", "!text.replaceAll(',', '.').includes(String(listing.area))"]),
        swap(["listing.area > 500", "listing.area >= 500"]),
        swap(["listing.area > 500", "listing.area > 1000"]),
        swap(["    doubts.push('area');\n", ""]),
        swap(["    checked.floors = null;\n", ""]),
        swap(["  if (listing.floor !== null", "  else if (listing.floor !== null"]),
        swap(["  return { listing: checked, doubts };", "  return { listing: doubts.length > 0 ? { rooms: null, area: null, floor: null, floors: null, price: null, pets: 'unknown' } : checked, doubts };"]),
      ],
    },
    {
      file: "assistant.ts",
      env: { MODEL_TIMEOUT_MS: 1500 },
      async probe(world) {
        const { fake, post } = world;
        const question = "Дом — ЖК «Сосны». Где взять ключи?";
        fake.chat = () => ({ hang: true });
        const silent = await post("/ask", { question }, { timeout: 5000 });
        if (silent.status === 0) return ["Модель молчит, в настройках срок 1,5 секунды. Прошло 5 секунд, а сервер человеку так и не ответил."];
        if (silent.status !== 200 || !silent.body?.human) return [`Модель молчит. Проверка ждала ответ 200 и human: true, а сервер ${describe(silent)}`];
        if (silent.ms < 1400) return [`Проверка поставила в настройках срок 1,5 секунды, а сервер сдался через ${(silent.ms / 1000).toFixed(1).replace(".", ",")}. Срок должен браться из настроек.`];
        if (!(await until(() => fake.aborted > 0, 2000))) return ["Человеку сервер ответил, но запрос к модели не оборвал: она продолжает писать ответ, который никому не нужен, и занимает процессор."];
        fake.chat = () => ({ status: 500 });
        const broken = await post("/ask", { question });
        if (broken.status !== 200 || !broken.body?.human) return [`Модель ответила ошибкой 500. Проверка ждала ответ 200 и human: true, а сервер ${describe(broken)}`];
        if (/[a-z]{4}/i.test(broken.body.answer)) return ["Модель ответила ошибкой 500.", `Человек получил технический текст: «${broken.body.answer}». Он для журнала, а человеку нужны понятные слова.`];
        await until(() => world.output.includes("ошибкой 500"), 1000);
        if (!world.output.includes("ошибкой 500")) return ["Модель ответила ошибкой 500. Человеку сервер ответил правильно, но в журнале о поломке ни слова: никто не узнает, что её пора чинить."];
        fake.chat = () => ({ text: '{ "quote": "Дверь подъ' });
        const cut = await post("/ask", { question });
        if (cut.status !== 200 || !cut.body?.human) return [`Модель оборвала JSON на полуслове. Проверка ждала ответ 200 и human: true, а сервер ${describe(cut)}`];
        fake.chat = reader;
        const well = await post("/ask", { question });
        if (well.body?.human !== false || well.body.answer !== TRUE_KEYS.answer) return [`Модель снова здорова и отвечает верно, а сервер ${describe(well)}`];
        const huge = await post("/ask", { question: letter(60_000) });
        if (!/длинн/.test(huge.body?.answer ?? "")) return [`Письмо не поместилось в окно. Человеку полезно знать причину: «слишком длинное». А сервер ${describe(huge)}`];
        return [];
      },
      right: [
        swap(["    return await askModel(question, AbortSignal.timeout(settings.timeoutMs));", "    const stop = new AbortController();\n    const timer = setTimeout(() => stop.abort(), settings.timeoutMs);\n    const found = await askModel(question, stop.signal);\n    clearTimeout(timer);\n    return found;"]),
      ],
      wrong: [
        swap(["AbortSignal.timeout(settings.timeoutMs)", "AbortSignal.timeout(30_000)"]),
        swap(["return await askModel", "return askModel"]),
        swap(["AbortSignal.timeout(settings.timeoutMs)", "AbortSignal.timeout(1000)"]),
        swap(["    console.error('Помощник не ответил:', error);\n", ""]),
        swap(["toHuman('Помощник сейчас не отвечает. Вопрос передан сотруднику.')", "toHuman(String(error))"]),
        swap(["askModel(question, AbortSignal.timeout(settings.timeoutMs))", "Promise.race([askModel(question), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('долго')), settings.timeoutMs))])"]),
        swap(["    console.error('Помощник не ответил:', error);\n", "    if (!(error instanceof Error && error.name === 'TimeoutError')) throw error;\n"]),
        swap(["    if (error instanceof TooLong) return toHuman('Письмо слишком длинное для помощника. Его прочитает сотрудник.');\n", ""]),
      ],
    },
  ],
};
