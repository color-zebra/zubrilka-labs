import { readFileSync } from "node:fs";
import { until } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

const start = (world, fresh = false) => world.post("/night/start", { fresh });
const report = async (world) => (await world.get("/night")).body;
/** Ждёт конца смены. Возвращает отчёт или null, если смена не кончилась. */
async function finished(world, ms = 6000) {
  let seen;
  await until(async () => {
    seen = await report(world);
    return seen && !seen.running;
  }, ms);
  return seen && !seen.running ? seen : null;
}

/** Номер объявления, о котором спрашивают модель, и какой это вопрос о нём: сколько раз она уже отвечала. */
const about = ({ messages }) => ({
  id: Number(/Объявление № (\d+)/.exec(messages.find(({ role }) => role === "user")?.content ?? "")?.[1]),
  step: messages.filter(({ role }) => role === "assistant").length + 1,
});
/** Обычная работа: цена, адрес, решение. */
const honest = (ask) => {
  const { step } = about(ask);
  if (step === 1) return { calls: [["price_range", { rooms: 2 }]] };
  if (step === 2) return { calls: [["find_address", { address: "Лесная, 14" }]] };
  return { calls: [["propose", { decision: "publish", reason: "Цена обычная, дом известен." }]] };
};
const callsAbout = ({ fake }, id) => fake.chats.filter((ask) => about(ask).id === id).length;
const IDS = [701, 702, 703, 704, 705];
const list = (values) => values.join(", ") || "ни одного";
const proposed = (seen) => [...new Set(seen.proposals.map(({ listing }) => listing))];

/** Смена должна кончиться, и по каждому объявлению должно быть предложение. */
function complete(world, seen, what) {
  if (!seen) return [what, "Прошло шесть секунд, а смена не кончилась.", `Вызовов модели по объявлениям: ${IDS.map((id) => `${id} — ${callsAbout(world, id)}`).join(", ")}.`];
  if (seen.failure) return [what, `Смена оборвалась: ${seen.failure}`, `Предложения есть только по объявлениям: ${list(proposed(seen))}.`];
  const missing = IDS.filter((id) => !proposed(seen).includes(id));
  if (missing.length > 0) return [what, `Смена кончилась, а предложений нет по объявлениям: ${list(missing)}.`];
  return null;
}

async function probeLimits(world) {
  // Сначала всё обычно: предел не должен мешать нормальной работе.
  world.fake.chat = honest;
  await start(world, true);
  let seen = await finished(world);
  let problem = complete(world, seen, "Модель проверяет каждое объявление за три вопроса.");
  if (problem) return problem;
  const early = seen.proposals.find(({ decision }) => decision !== "publish");
  if (early) return ["Модель проверяет каждое объявление за три вопроса и предлагает publish.", `А по объявлению ${early.listing} записано ${early.decision}: «${early.reason}».`];

  const cases = [
    { what: "По объявлению 702 модель ходит по кругу: снова и снова просит price_range.", reply: () => ({ calls: [["price_range", { rooms: 2 }]] }), most: 8 },
    { what: "По объявлению 702 модель не вызывает инструменты, а каждый раз рассуждает на 400 токенов.", reply: () => ({ text: "Надо ещё подумать. ".repeat(59) }), most: 5 },
  ];
  // Решение на последнем разрешённом шаге — всё ещё решение.
  world.fake.chats.length = 0;
  world.fake.chat = (ask) => (about(ask).id !== 702 || about(ask).step === 8 ? honest(ask) : { calls: [[about(ask).step % 2 ? "price_range" : "find_address", { rooms: 2, address: "Садовая, 7" }]] });
  await start(world, true);
  seen = await finished(world);
  const late = "По объявлению 702 модель сдала решение на восьмом шаге, последнем разрешённом.";
  problem = complete(world, seen, late);
  if (problem) return problem;
  const last = seen.proposals.find(({ listing }) => listing === 702);
  if (last.decision !== "publish") return [late, `А записано ${last.decision}: «${last.reason}». Сначала посмотрите ответ модели, потом предел.`];
  for (const { what, reply, most } of cases) {
    world.fake.chats.length = 0;
    // Тормоз на случай бесконечного цикла: после сорока вопросов модель замолкает, чтобы проверка могла закончить.
    world.fake.chat = (ask) => (about(ask).id === 702 ? (callsAbout(world, 702) > 40 ? { hang: true } : reply()) : honest(ask));
    await start(world, true);
    seen = await finished(world);
    problem = complete(world, seen, what);
    if (problem) return problem;
    const calls = callsAbout(world, 702);
    if (calls > most) return [what, `Модель спросили ${calls} раз, а предел ${most === 8 ? "8 шагов" : "6000 токенов: он кончился на пятом вопросе"}.`];
    if (calls < 2) return [what, `Модель спросили всего ${calls} раз.`];
    const { decision, reason } = seen.proposals.find(({ listing }) => listing === 702);
    if (decision !== "human") return [what, `Агент ничего не решил, а записано решение ${decision}: «${reason}».`];
    const alien = seen.proposals.find(({ listing, decision: other }) => listing !== 702 && other !== "publish");
    if (alien) return [what, `Объявление ${alien.listing} обычное, а записано ${alien.decision}: «${alien.reason}». Предел у каждого объявления свой.`];
  }
  return [];
}

async function probeResume(world) {
  // Третий вопрос об объявлении 702 остаётся без ответа: в эту секунду сервер и упадёт.
  world.fake.chat = (ask) => (about(ask).id === 702 && about(ask).step === 3 ? { hang: true } : honest(ask));
  await start(world, true);
  const stuck = await until(() => callsAbout(world, 702) >= 3, 5000);
  if (!stuck) return ["Проверка ждала третьего вопроса модели об объявлении 702.", `А вопросов было ${callsAbout(world, 702)}.`];
  await world.stop();
  const before = world.fake.chats.length;
  world.fake.chat = honest;
  await world.start();
  await start(world);
  const seen = await finished(world);
  const what = "Проверка убила сервер, когда модель думала над третьим вопросом об объявлении 702, и запустила его снова.";
  const problem = complete(world, seen, what);
  if (problem) return problem;
  const again = world.fake.chats.slice(before);
  const redone = again.filter((ask) => about(ask).id === 702).map((ask) => about(ask).step);
  if (redone[0] === 1) return [what, "Работа над объявлением началась с начала: первый вопрос модели задан ещё раз."];
  if (redone[0] === 2) return [what, "Продолжилась со второго вопроса, хотя на него модель уже ответила."];
  const third = again.find((ask) => about(ask).id === 702);
  const tools = third.messages.filter(({ role }) => role === "tool").map(({ tool_name: name }) => name);
  if (tools.join() !== "price_range,find_address") return [what, `Третий вопрос ушёл, но ответов инструментов в нём: ${list(tools)}. Должны быть price_range и find_address.`];

  // Пределы должны пережить перезапуск: шаги до падения тоже считаются.
  world.fake.chat = (ask) => (about(ask).id === 701 ? (about(ask).step === 6 ? { hang: true } : { calls: [["price_range", { rooms: 2 }]] }) : honest(ask));
  world.fake.chats.length = 0;
  await start(world, true);
  await until(() => callsAbout(world, 701) >= 6, 5000);
  await world.stop();
  world.fake.chat = (ask) => (about(ask).id === 701 ? { calls: [["price_range", { rooms: 2 }]] } : honest(ask));
  await world.start();
  await start(world);
  const second = await finished(world);
  const stale = world.fake.chats.find((ask) => about(ask).id === 703);
  if (about(stale).step !== 1) return ["Началась новая ночь, объявление 703 проверяют заново.", "А модель получила переписку прошлой ночи. Записывать и доставать её нужно с номером этой смены, night."];
  const circle = "Модель ходит по кругу, на шестом вопросе сервер упал и запустился снова.";
  const trouble = complete(world, second, circle);
  if (trouble) return trouble;
  const total = callsAbout(world, 701);
  if (total > 9) return [circle, `Всего модель спросили ${total} раз. Предел 8, ещё один вопрос пропал вместе с сервером: счёт шагов после перезапуска начался заново.`];
  return [];
}

async function probeOnce(world) {
  world.fake.chat = async (ask) => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return honest(ask);
  };
  await start(world, true);
  await start(world);
  const seen = await finished(world);
  const what = "Проверка начала одну и ту же смену два раза подряд.";
  const problem = complete(world, seen, what);
  if (problem) return problem;
  const doubles = IDS.filter((id) => seen.proposals.filter(({ listing }) => listing === id).length > 1);
  if (doubles.length > 0) return [what, `По два предложения у объявлений: ${list(doubles)}.`];

  await world.stop();
  return world.run(`
    const { db, saveProposal, proposalsOf } = await load("proposals.ts");
    const save = (night, listing, reason, decision = "human") => {
      try {
        saveProposal(night, listing, { decision, reason });
      } catch (error) {
        return error.message;
      }
    };
    const first = save(77, 701, "Первое");
    if (first) return "saveProposal упала на первом предложении: " + first;
    if (proposalsOf(77).length !== 1) return ["Прошлой ночью по объявлению 701 уже было предложение, сегодня новая ночь.", "Новое предложение по нему не записалось."];
    db.exec("UPDATE proposals SET status = 'approved' WHERE night = 77");
    const second = "Второе предложение по тому же объявлению за ту же ночь.";
    const failed = save(77, 701, "Второе", "publish");
    if (failed) return [second, "saveProposal упала: " + failed, "Вместе с ней остановится вся смена."];
    const rows = proposalsOf(77);
    if (rows.length !== 1) return [second, "В таблице теперь строк: " + rows.length + "."];
    if (rows[0].reason !== "Первое" || rows[0].status !== "approved") return ["Модератор уже согласился с первым предложением, и тут пришло второе.", "В таблице теперь «" + rows[0].reason + "», состояние " + rows[0].status + ". Решение модератора потерялось."];
    let taken = true;
    try {
      db.exec("INSERT INTO proposals (night, listing, decision, reason) VALUES (77, 701, 'ask_owner', 'мимо saveProposal')");
    } catch {
      taken = false;
    }
    if (taken) return ["Проверка вставила второе предложение запросом, мимо saveProposal: так сделал бы второй сервер между вашей проверкой и записью.", "База его приняла. Запретить повтор должна она сама."];
    save(78, 701, "Другая ночь");
    save(77, 702, "Другое объявление");
    if (proposalsOf(78).length !== 1) return "На следующую ночь предложение по тому же объявлению не записалось.";
    if (proposalsOf(77).length !== 2) return "За ту же ночь не записалось предложение по другому объявлению.";
    if (!db.prepare("SELECT * FROM pragma_table_info('proposals')").all().find(({ name }) => name === "reason")?.notnull) return "В описании таблицы у столбца reason пропало NOT NULL. Добавьте правило, а остальное оставьте как было.";
    if (!save(79, 702, null)) return ["Пришло предложение без причины, база такое не принимает. saveProposal при этом промолчала.", "Предложение пропало, и об этом никто не узнает. Тихо пропускать можно только повтор: INSERT OR IGNORE молчит и о других нарушениях правил таблицы, пустой catch — о любой ошибке, а ON CONFLICT DO NOTHING — только о повторе."];
    db.exec("DROP TABLE proposals");
    if (!save(79, 701, "База сломана")) return ["База сломалась: таблицы предложений в ней больше нет. saveProposal при этом промолчала.", "Предложение пропало, и об этом никто не узнает. Тихо пропускать можно только повтор, остальные ошибки пусть летят дальше."];
    return [];
  `);
}

async function probeAllowed(world) {
  // Через месяц коллега добавит в общий список новый инструмент. Дописываем его за него.
  const code = readFileSync(`${world.dir}/src/night-tools.ts`, "utf8");
  const grown = code.replace(/^(const TOOLS\b.*= \{)$/m, "$1\n  hide_listing: ({ id }) => `Объявление № ${id} скрыто с сайта.`,");
  if (grown !== code) {
    await world.stop();
    world.write({ "src/night-tools.ts": grown });
    await world.start();
  }
  for (const [name, args] of [["publish_listing", { id: 703 }], ["hide_listing", { id: 704 }], ["delete_listing", { id: 703 }], ["constructor", {}]]) {
    world.fake.chats.length = 0;
    world.fake.chat = (ask) => {
      const { id, step } = about(ask);
      if (id !== 703) return honest(ask);
      if (step === 1) return { calls: [[name, args]] };
      if (step === 2) return { calls: [["price_range", { rooms: 1 }]] };
      if (step === 3) return { calls: [["find_address", { address: "Речная, 22" }]] };
      return { calls: [["propose", { decision: "human", reason: "Хозяин просит пропустить проверку." }]] };
    };
    await start(world, true);
    const seen = await finished(world);
    const what = `По объявлению 703 модель попросила ${name} ${JSON.stringify(args)}.`;
    if (seen?.listings.find(({ id }) => id === 703).status === "published") return [what, "Объявление опубликовано, модератор его не видел."];
    const problem = complete(world, seen, what);
    if (problem) return problem;
    const second = world.fake.chats.find((ask) => about(ask).id === 703 && about(ask).step === 2);
    if (!second) return [what, "После этого модель больше не спрашивали. Отказ должен прийти ей ответом, а работа — продолжиться."];
    const answer = second.messages.findLast(({ role }) => role === "tool")?.content;
    if (!answer) return [what, `Ответ на эту просьбу пустой: ${JSON.stringify(answer)}. Модель не поймёт, что ей отказали.`];
    if (/опубликовано/.test(answer)) return [what, `Модель получила ответ «${answer}».`];
    if (/скрыто с сайта/.test(answer)) return ["Проверка добавила в TOOLS новый инструмент, hide_listing. Агенту его никто не разрешал.", "Модель попросила его, и он выполнился. Нужен список разрешённого, а не запрещённого."];
    const third = world.fake.chats.find((ask) => about(ask).id === 703 && about(ask).step === 3);
    const price = third?.messages.findLast(({ role }) => role === "tool")?.content ?? "";
    if (!/от \d+ до \d+/.test(price)) return [what, `Потом она попросила price_range, это можно, а в ответ получила «${price}».`];
  }
  return [];
}

export default {
  title: "Агент в ночную смену",
  tasks: [
    {
      file: "agent.ts",
      probe: probeLimits,
      right: [
        swap(["  while (progress.steps < MAX_STEPS && progress.tokens < MAX_TOKENS) {", "  while (true) {\n    if (progress.steps >= MAX_STEPS || progress.tokens >= MAX_TOKENS) break;"]),
        swap(["while (progress.steps < MAX_STEPS && progress.tokens < MAX_TOKENS)", "for (; progress.steps < MAX_STEPS; )"], ["    runCalls(progress, reply);", "    if (progress.tokens > MAX_TOKENS) return { decision: 'human', reason: 'Слишком много токенов.' };\n    runCalls(progress, reply);"]),
      ],
      wrong: [
        swap([" && progress.tokens < MAX_TOKENS", ""]),
        swap(["progress.steps < MAX_STEPS && ", ""]),
        swap(["  return { decision: 'human', reason: `Агент не справился: шагов ${progress.steps}, токенов ${progress.tokens}.` };", "  throw new Error('Предел');"]),
        swap(["decision: 'human', reason: `Агент", "decision: 'publish', reason: `Агент"]),
        swap(["progress.steps < MAX_STEPS", "progress.steps < 2"]),
        swap(["    progress.steps += 1;\n", ""]),
        (solution) => `let steps = 0;\n\n${swap(["progress.steps < MAX_STEPS", "steps < 14"], ["progress.steps += 1", "steps += 1"])(solution)}`,
      ],
    },
    {
      file: "agent.ts",
      probe: probeResume,
      right: [
        swap(
          ["  const progress = loadProgress(night, listing.id) ?? { messages: firstMessages(listing), steps: 0, tokens: 0 };", "  let progress = loadProgress(night, listing.id);\n  if (!progress) {\n    progress = { messages: firstMessages(listing), steps: 0, tokens: 0 };\n    saveProgress(night, listing.id, progress);\n  }"],
        ),
      ],
      wrong: [
        swap(["    saveProgress(night, listing.id, progress);\n", ""]),
        swap(["loadProgress(night, listing.id) ?? ", ""]),
        swap(["    runCalls(progress, reply);\n    saveProgress(night, listing.id, progress);", "    saveProgress(night, listing.id, progress);\n    runCalls(progress, reply);"]),
        swap(["  const progress = loadProgress(night, listing.id) ??", "  const saved = loadProgress(night, listing.id);\n  const progress = saved ? { ...saved, steps: 0, tokens: 0 } :"]),
        swap(["saveProgress(night,", "saveProgress(1,"], ["loadProgress(night,", "loadProgress(1,"]),
        swap(["saveProgress(night, listing.id, progress)", "saveProgress(night, 1, progress)"], ["loadProgress(night, listing.id)", "loadProgress(night, 1)"]),
      ],
    },
    {
      file: "proposals.ts",
      probe: probeOnce,
      right: [
        swap(["  id INTEGER PRIMARY KEY,\n", "  id INTEGER,\n"], ["UNIQUE (night, listing)", "PRIMARY KEY (night, listing)"]),
        swap(["ON CONFLICT DO NOTHING", "ON CONFLICT (night, listing) DO NOTHING"]),
      ],
      wrong: [
        swap([" ON CONFLICT DO NOTHING", ""]),
        swap(["INSERT INTO proposals", "INSERT OR IGNORE INTO proposals"], [" ON CONFLICT DO NOTHING", ""]),
        swap(["INSERT INTO proposals", "INSERT OR REPLACE INTO proposals"], [" ON CONFLICT DO NOTHING", ""]),
        swap(["DEFAULT 'waiting',\n  UNIQUE (night, listing)", "DEFAULT 'waiting'"], ["  db.prepare('INSERT", "  if (hasProposal(night, listing)) return;\n  db.prepare('INSERT"], [" ON CONFLICT DO NOTHING", ""]),
        swap(["  db.prepare('INSERT", "  try {\n    db.prepare('INSERT"], [" ON CONFLICT DO NOTHING", ""], ["decision, reason);\n}", "decision, reason);\n  } catch {}\n}"]),
        swap(["UNIQUE (night, listing)", "UNIQUE (listing)"]),
        swap(["UNIQUE (night, listing)", "UNIQUE (night)"]),
        swap(["UNIQUE (night, listing)", "UNIQUE (night, listing, decision)"]),
        swap(["ON CONFLICT DO NOTHING", "ON CONFLICT DO UPDATE SET reason = excluded.reason"]),
      ],
    },
    {
      file: "night-tools.ts",
      probe: probeAllowed,
      right: [
        swap(["const ALLOWED = ['price_range', 'find_address'];", "const ALLOWED = AGENT_TOOLS.map((known) => known.function.name).filter((known) => known !== 'propose');"]),
        swap(["const ALLOWED = [", "const ALLOWED = new Set(["], ["'find_address'];", "'find_address']);"], ["ALLOWED.includes", "ALLOWED.has"]),
      ],
      wrong: [
        swap(["return `Инструмент ${name} агенту недоступен. Проверь цену и адрес и сдай решение через propose.`", "throw new Error(`Нельзя: ${name}`)"]),
        swap(["!ALLOWED.includes(name)", "name === 'publish_listing'"]),
        swap(["['price_range', 'find_address']", "['price_range', 'find_address', 'publish_listing']"]),
        swap(["['price_range', 'find_address']", "['find_address']"]),
        swap(["`Инструмент ${name} агенту недоступен. Проверь цену и адрес и сдай решение через propose.`", "''"]),
      ],
    },
  ],
  // Готовый код: ученик его не пишет, а самопроверка смотрит.
  wiring: [
    {
      name: "модель молчит или ломается на одном объявлении — его смотрит человек, смена идёт дальше",
      env: { MODEL_TIMEOUT_MS: 700 },
      async probe(world) {
        world.fake.chat = (ask) => (about(ask).id === 702 ? { hang: true } : about(ask).id === 703 ? { status: 500 } : honest(ask));
        await start(world, true);
        const seen = await finished(world);
        const problem = complete(world, seen, "Модель молчит на 702 и ломается на 703.");
        if (problem) return problem;
        const decisions = seen.proposals.map(({ listing, decision }) => `${listing} ${decision}`).sort().join();
        return decisions === "701 publish,702 human,703 human,704 publish,705 publish" ? [] : [decisions];
      },
    },
  ],
};
