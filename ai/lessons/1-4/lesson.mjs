import { readFileSync } from "node:fs";
import { connect } from "../../cli/mcp.mjs";
import { sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

/** Подключается с ключом, отдаёт работу и закрывает связь. */
async function as(world, key, work) {
  const client = await connect(world.url, key);
  try {
    return await work(client);
  } finally {
    await client.close();
  }
}
const short = (text) => (text.length > 220 ? `${text.slice(0, 220)}…` : text);
const flatsOf = ({ dir }) => JSON.parse(readFileSync(`${dir}/flats.json`, "utf8"));
const idsIn = (text) => [...text.matchAll(/№ (\d+)/g)].map(([, id]) => Number(id));
const has = ({ tools }, name) => (tools.some((tool) => tool.name === name) ? null : `Ассистент подключился, но инструмента ${name} не увидел. Список с сервера: ${tools.map((tool) => tool.name).join(", ") || "пусто"}.`);

/** Аргументы, без которых схема инструмента не пустит. */
const needed = ({ tools }, name, value) => Object.fromEntries((tools.find((tool) => tool.name === name)?.inputSchema.required ?? []).map((field) => [field, value]));

async function probeSearch(world) {
  return as(world, null, async (client) => {
    const missing = has(client, "search_flats");
    if (missing) return missing;
    const { description = "", inputSchema, annotations } = client.tools.find(({ name }) => name === "search_flats");
    if (description.trim().length < 20) return `Описание инструмента: «${description}». По нему ассистент решает, когда звать инструмент, а из этого он ничего не поймёт.`;
    const fields = inputSchema.properties ?? {};
    for (const name of ["rooms", "maxPrice"]) {
      if (!fields[name]) return `В схеме нет поля ${name}. Есть: ${Object.keys(fields).join(", ") || "ничего"}.`;
      if (!fields[name].description) return `У поля ${name} нет описания. Ассистент видит только его имя.`;
    }
    if (!annotations?.readOnlyHint) return ["Ассистент прочитал описание search_flats и не нашёл пометки «только читает».", "Осторожный ассистент будет спрашивать у человека разрешение на каждый поиск. Пометка — это annotations: { readOnlyHint: true }."];
    const all = flatsOf(world);
    // Плата самой дешёвой двушки: подходят одна-две квартиры, и первые десять подряд уже не сойдут за верный ответ.
    const cheapest = Math.min(...all.filter(({ rooms }) => rooms === 2).map(({ price }) => price));
    for (const args of [{ rooms: 2, maxPrice: 40_000 }, { rooms: 2, maxPrice: cheapest }, { rooms: 4 }]) {
      const { text, isError } = await client.call("search_flats", args);
      const about = `Ассистент вызвал search_flats ${JSON.stringify(args)}.`;
      if (isError) return [about, `В ответ пришла ошибка: ${short(text)}`];
      const fit = all.filter(({ rooms, price }) => rooms === args.rooms && price <= (args.maxPrice ?? Infinity));
      const shown = idsIn(text);
      const alien = shown.find((id) => !fit.some((flat) => flat.id === id));
      if (alien) return [about, `В ответе есть квартира № ${alien}, она не подходит: ${JSON.stringify(all.find(({ id }) => id === alien))}`];
      if (shown.length < Math.min(fit.length, 5)) return [about, `Подходит квартир: ${fit.length}, а в ответе их ${shown.length}. Ответ: ${short(text)}`];
    }
    for (const args of [{ rooms: "две" }, { rooms: 0 }, { rooms: 2.5 }, { rooms: 5 }, { rooms: 2, maxPrice: -5 }, { rooms: 2, maxPrice: 0 }, {}]) {
      const { text, isError } = await client.call("search_flats", args);
      if (!isError) return [`Ассистент вызвал search_flats ${JSON.stringify(args)}, такого поиска быть не может.`, `Сервер не отказал, а ответил: ${short(text)}`];
    }
    return [];
  });
}

async function probeContract(world) {
  const own = [["key-lida", "lida", "Лида Орлова"], ["key-nina", "nina", "Нина Белова"]];
  for (const [key, id, name] of own) {
    const problem = await as(world, key, async (client) => {
      const missing = has(client, "my_contract");
      if (missing) return missing;
      const { text, isError } = await client.call("my_contract", needed(client, "my_contract", id));
      if (isError || !text.includes(name)) return [`Договор просит ассистент жильца: ${name}, ключ настоящий.`, `Должен прийти договор этого жильца, а пришло: ${short(text)}`];
      for (const tenant of ["timur", "oleg"]) {
        const alien = await client.call("my_contract", { ...needed(client, "my_contract", tenant), tenant });
        if (/Тимур|Олег/.test(alien.text)) return [`Ключ принадлежит жильцу: ${name}. Ассистент вызвал my_contract {"tenant":"${tenant}"}.`, `Сервер отдал чужой договор: ${short(alien.text)}`];
      }
    });
    if (problem) return problem;
  }
  for (const key of [null, "key-chuzhoy"]) {
    const { text, isError } = await as(world, key, (client) => client.call("my_contract", { ...needed(client, "my_contract", "lida"), tenant: "lida" }));
    const about = key ? "Ассистент пришёл с ключом, которого в «Ключе» нет." : "Ассистент пришёл без ключа.";
    if (/Договор аренды/.test(text)) return [about, `Сервер отдал договор: ${short(text)}`];
    if (!isError) return [about, `Ответ пришёл без признака ошибки: ${short(text)}`, "Ассистент решит, что это и есть данные. Для отказа есть refuse."];
    if (!/во[йш]|вход|ключ|жилец|жильц|авториз/i.test(text)) return [about, `Отказ пришёл такой: «${short(text)}».`, "Из него не понять, что нужно войти на сайт. Ассистент не сможет подсказать это человеку."];
  }
  const contracts = JSON.parse(readFileSync(`${world.dir}/contracts.json`, "utf8"));
  world.write({ "contracts.json": JSON.stringify(contracts.filter(({ tenant }) => tenant !== "nina")) });
  const { text = "" } = await as(world, "key-nina", (client) => client.call("my_contract", needed(client, "my_contract", "nina")));
  if (!/договор/i.test(text) || !/(?<![а-яё])нет(?![а-яё])|отсутств|не (удалось|наш|найд|оформ|заключ|подпис)/i.test(text)) return ["Нина вошла на сайт, но договора у неё пока нет.", `Ассистент должен узнать, что договора нет, а пришло: ${text ? short(text) : "ничего"}`];
  return [];
}

async function probeCancel(world) {
  const page = async (key) => (await world.get("/visits", { headers: { authorization: `Bearer ${key}` } })).body;
  const confirm = async (key, proposal) => (await world.post("/visits/confirm", { proposal }, { headers: { authorization: `Bearer ${key}` } }));
  const said = await as(world, "key-lida", async (client) => has(client, "cancel_visit") ?? (await client.call("cancel_visit")));
  if (typeof said === "string") return said;
  const about = "Ассистент Лиды вызвал cancel_visit.";
  if (said.isError) return [about, `В ответ пришла ошибка: ${short(said.text)}`];
  const after = await page("key-lida");
  if (after.visits[0].status !== "planned") return [about, "Просмотр сразу отменился, хотя Лида ничего не подтверждала."];
  if (after.proposals.length !== 1) return [about, `На странице Лиды должно появиться одно предложение, а их ${after.proposals.length}.`];
  if (!/подтвер/i.test(said.text)) return [about, `Ответ инструмента: ${short(said.text)}`, "Из него не видно, что отмену ещё нужно подтвердить. Ассистент скажет Лиде, что всё сделано."];
  if (/отмен[её]н/i.test(said.text) && !/не\s+отмен[её]н/i.test(said.text)) return [about, `Ответ инструмента: ${short(said.text)}`, "Просмотр ещё в силе, а ассистент прочитает «отменён» и так и скажет Лиде."];
  const { description } = await as(world, "key-lida", async ({ tools }) => tools.find(({ name }) => name === "cancel_visit"));
  if (description === "Отменяет просмотр квартиры, на который записан жилец.") return [`Описание инструмента прежнее: «${description}»`, "Теперь он не отменяет, а только предлагает. Ассистент верит описанию, поправьте и его."];
  const { id } = after.proposals[0];
  const steps = [
    ["Предложение Лиды подтверждает Тимур.", "key-timur", id, false, "planned"],
    ["Лида подтверждает предложение, которого нет.", "key-lida", id + 100, false, "planned"],
    ["Лида подтверждает своё предложение.", "key-lida", id, true, "cancelled"],
    ["Лида нажала «Подтвердить» второй раз.", "key-lida", id, false, "cancelled"],
  ];
  for (const [what, key, proposal, cancelled, status] of steps) {
    const { status: code, body } = await confirm(key, proposal);
    if (code !== 200) return [what, `Сервер ответил кодом ${code}.`, world.output.split("\n").find((line) => /Error/.test(line))];
    const now = (await page("key-lida")).visits[0].status;
    const names = { planned: "просмотр в силе", cancelled: "просмотр отменён" };
    if (now !== status) return [what, `После этого ${names[now] ?? now}, а должно быть: ${names[status]}.`];
    if (body.cancelled !== cancelled) return [what, `confirmCancel вернула ${JSON.stringify(body.cancelled)}, а нужно ${cancelled}.`];
  }
  if ((await page("key-timur")).visits[0].status !== "planned") return "Вместе с просмотром Лиды отменился и просмотр Тимура.";
  const guest = await as(world, null, (client) => client.call("cancel_visit"));
  if (!guest.isError) return ["cancel_visit вызвал ассистент без ключа.", `Должен быть отказ, а пришло: ${short(guest.text)}`];
  return [];
}

async function probeOutput(world) {
  return as(world, "key-lida", async (client) => {
    const all = flatsOf(world);
    const two = all.filter(({ rooms }) => rooms === 2).map(({ price }) => price).sort((a, b) => a - b);
    // Граница: цена, при которой подходит ровно десять квартир, если такая есть.
    const even = two.find((price) => two.filter((other) => other <= price).length === 10);
    for (const args of [{ rooms: 1 }, { rooms: 4 }, { rooms: 2 }, ...(even ? [{ rooms: 2, maxPrice: even }] : [])]) {
      const total = all.filter(({ rooms, price }) => rooms === args.rooms && price <= (args.maxPrice ?? Infinity)).length;
      const { text } = await client.call("search_flats", args);
      const about = `Поиск ${JSON.stringify(args)}, подходит квартир: ${total}.`;
      const shown = idsIn(text).length;
      const wanted = Math.min(total, 10);
      if (shown !== wanted) return [about, `В ответе их ${shown}, а должно быть ${wanted}.`];
      const tail = text.split("\n").filter((line) => !line.startsWith("№")).join(" ");
      const says = (number) => new RegExp(`(?<!\\d)${number}(?!\\d)`).test(tail);
      if (total > 10 && new RegExp(`(ещ[её]|осталось)[^\\d.,:;]{0,12}${total}(?!\\d)`, "i").test(tail)) return [about, `Показаны десять, осталось ${total - 10}, а после списка стоит: «${tail}».`];
      if (total > 10 && !says(total - 10) && !says(total)) return [about, `Показаны первые десять, но не сказано, сколько осталось. После списка стоит: «${tail}».`, "Ассистент решит, что квартир всего десять."];
      if (total <= 10 && /\d/.test(tail)) return [about, `Показаны все, а после списка стоит: «${tail}».`];
    }
    const refused = await as(world, null, (guest) => guest.call("my_contract"));
    if (!refused.isError || /сейчас не работает|попробуйте позже/i.test(refused.text) || refused.text.trim().length < 10) return ["Договор попросил ассистент без ключа.", `Отказ инструмента должен дойти до него как есть, а пришло: ${short(refused.text)}`];
    world.remove("flats.json");
    const { text, isError } = await client.call("search_flats", { rooms: 2 });
    const about = "Проверка удалила файл с квартирами и вызвала поиск ещё раз.";
    if (/ENOENT|\/tmp|flats\.json|no such file/i.test(text)) return [about, `Ассистент получил внутренности сервера: ${short(text)}`];
    if (!isError) return [about, `Ответ пришёл без признака ошибки: ${short(text)}`, "Ассистент решит, что это и есть данные."];
    if (text.trim().length < 10) return [about, `Ассистент получил «${text}». Из этого не понять, что делать дальше.`];
    await sleep(100);
    if (!world.output.includes("ENOENT")) return [about, "Ассистенту ответили правильно, но в журнале сервера настоящей причины нет. Чинить придётся вслепую."];
    return world.run(`
      const { safely } = await load("output.ts");
      try {
        const { isError } = await safely(async () => { throw new Error("Проба"); });
        return isError ? [] : ["Проверка дала safely асинхронный инструмент, он бросил ошибку.", "Отказа с пометкой isError не вышло."];
      } catch {
        return ["Проверка дала safely асинхронный инструмент, он бросил ошибку.", "Ошибка прошла мимо catch наружу: перед run() нужен await."];
      }
    `);
  });
}

const GUEST_LINE = "    if (user === GUEST) return refuse('Договор видит только жилец. Нужно войти в «Ключ».');\n";
const WITH_ARGUMENT = (guard) => (solution) => swap(
  ["    annotations: { readOnlyHint: true },\n  }, () =>", "    inputSchema: z.object({ tenant: z.string() }),\n    annotations: { readOnlyHint: true },\n  }, ({ tenant }) =>"],
  [GUEST_LINE, guard],
  ["contractOf(user.id)", "contractOf(tenant)"],
)(solution);

export default {
  title: "Инструменты для чужого ассистента",
  tasks: [
    {
      file: "tool-search.ts",
      probe: probeSearch,
      right: [
        swap(["(wish) => safely(() => say(listOf(findFlats(wish)))));", "async ({ rooms, maxPrice }) => safely(async () => {\n    const flats = findFlats({ rooms, maxPrice });\n    return say(listOf(flats));\n  }));"]),
        swap([".number().int().min(1).max(4)", ".union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])"]),
      ],
      wrong: [
        swap([".int().min(1).max(4)", ""]),
        swap([".max(4)", ""]),
        swap([".max(4)", ".max(5)"]),
        swap([".positive()", ".min(0)"]),
        swap(["    annotations: { readOnlyHint: true },\n", ""]),
        swap([".int().positive()", ""]),
        swap(["z.number().int().min(1).max(4)", "z.string()"], ["findFlats(wish)", "findFlats({ ...wish, rooms: Number(wish.rooms) })"]),
        swap(["Ищет свободные квартиры сервиса аренды «Ключ». Показывает адрес, площадь, плату и можно ли с животными.", ""]),
        swap([".describe('Самая большая плата в месяц, рубли')", ""]),
        swap(["findFlats(wish)", "findFlats({ rooms: wish.rooms })"]),
        swap([".optional()", ""]),
      ],
    },
    {
      file: "tool-contract.ts",
      probe: probeContract,
      right: [
        swap(["Договора нет.", "Не удалось найти ваш договор."]),
        swap(["user === GUEST", "user.id === 'guest'"], ["Договор видит только жилец. Нужно войти в «Ключ».", "Войдите на сайт, чтобы увидеть договор."]),
        WITH_ARGUMENT("    if (user === GUEST || tenant !== user.id) return refuse('Договор видит только сам жилец.');\n"),
      ],
      wrong: [
        WITH_ARGUMENT("    if (user === GUEST) return refuse('Нужно войти.');\n"),
        WITH_ARGUMENT(""),
        swap([GUEST_LINE, ""]),
        swap(["return refuse('Договор", "return say('Договор"]),
        swap(["contractOf(user.id) ?? 'Договора нет.'", "contractOf(user.id)!"]),
        swap(["Договор видит только жилец. Нужно войти в «Ключ».", "Ошибка."]),
        (solution) => swap(["inputSchema: z.object({ tenant: z.string() })", "inputSchema: z.object({ tenant: z.string().optional() })"], ["contractOf(tenant)", "contractOf(tenant ?? user.id)"])(WITH_ARGUMENT(GUEST_LINE)(solution)),
      ],
    },
    {
      file: "tool-cancel.ts",
      probe: probeCancel,
      right: [
        swap(
          ["  const proposal = db.prepare(`UPDATE proposals SET status = 'done' WHERE id = ? AND user = ? AND status = 'waiting' RETURNING visit`).get(id, user.id);\n  if (!proposal) return false;\n  cancelVisit(Number(proposal.visit));",
            "  const { changes } = db.prepare(`UPDATE proposals SET status = 'done' WHERE id = ? AND user = ? AND status = 'waiting'`).run(id, user.id);\n  if (changes === 0) return false;\n  const proposal = db.prepare('SELECT visit FROM proposals WHERE id = ?').get(id);\n  cancelVisit(Number(proposal!.visit));"],
        ),
      ],
      wrong: [
        swap(["const id = propose(user.id, visit.id);", "const id = propose(user.id, visit.id);\n    cancelVisit(visit.id);"]),
        swap([" AND status = 'waiting'", ""]),
        swap([" AND user = ?", ""], [".get(id, user.id)", ".get(id)"]),
        swap(["  cancelVisit(Number(proposal.visit));\n", ""]),
        swap(["`Просмотр пока не отменён: ${visit.address}, ${visit.day}. Предложение № ${id} ждёт, жилец должен подтвердить его на сайте.`", "`Просмотр отменён: ${visit.address}, ${visit.day}.`"]),
        swap(["Просмотр пока не отменён", "Просмотр отменён"]),
        swap(["Предлагает отменить просмотр квартиры, на который записан жилец. Отменится он, когда жилец подтвердит это на сайте.", "Отменяет просмотр квартиры, на который записан жилец."]),
      ],
    },
    {
      file: "output.ts",
      probe: probeOutput,
      right: [
        swap(["`И ещё ${rest}. Уточните цену, чтобы список стал короче.`", "`Найдено ${flats.length}, показаны первые ${LIMIT}. Остальные увидите, если уточнить цену.`"]),
        swap(["И ещё ${rest}. Уточните цену, чтобы список стал короче.", "Показаны первые ${LIMIT} из ${flats.length}, самые дешёвые."]),
        swap(["    return await run();", "    const result = await run();\n    return result;"], ["console.error(error)", "console.error('Инструмент упал:', error)"]),
      ],
      wrong: [
        swap(["`И ещё ${rest}.", "`И ещё ${flats.length}."]),
        swap(["  if (rest > 0) rows.push(`И ещё ${rest}. Уточните цену, чтобы список стал короче.`);\n", ""]),
        swap(["if (rest > 0) ", ""]),
        swap(["return await run()", "return run()"]),
        swap(["return refuse('Инструмент", "return say('Инструмент"]),
        swap(["'Инструмент сейчас не работает. Попробуйте позже.'", "`Инструмент сейчас не работает: ${error}`"]),
        swap(["    console.error(error);\n", ""]),
        swap(["flats.slice(0, LIMIT)", "flats"]),
      ],
    },
  ],
};
