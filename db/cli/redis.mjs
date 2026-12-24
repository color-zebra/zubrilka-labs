// Задания с командами Redis: файл 1.redis, по одной команде в строке. Проверка выполняет его в своей пустой базе Redis
// и сравнивает с эталоном последний ответ, ключи, их содержимое и срок жизни. Данные ученика она не трогает.
import { withRedis } from "./stores.mjs";

/** Строка файла → слова команды. Кавычки — как в redis-cli; строки с # — заметки ученика. */
export function parseCommands(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*>\s?/, "").trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => [...line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(([, double, single, plain]) => double ?? single ?? plain));
}

function formatReply(reply) {
  if (reply === null) return "(nil)";
  if (typeof reply === "number") return `(integer) ${reply}`;
  if (Array.isArray(reply)) return reply.length ? reply.map((item, i) => `${i + 1}) ${formatReply(item)}`).join("\n") : "(empty array)";
  return ["OK", "PONG", "QUEUED"].includes(reply) ? reply : `"${reply}"`;
}

/** lab run: команды по очереди и ответы, как их печатает redis-cli. */
export const runRedis = (text) =>
  withRedis(async (client) => {
    for (const command of parseCommands(text)) {
      console.log(`> ${command.join(" ")}`);
      try {
        console.log(formatReply(await client.sendCommand(command)));
      } catch (error) {
        console.log(`(error) ${error.message}`);
        return false;
      }
    }
    return true;
  });

const READ = {
  string: (client, key) => client.sendCommand(["GET", key]),
  zset: (client, key) => client.sendCommand(["ZRANGE", key, "0", "-1", "WITHSCORES"]),
  hash: async (client, key) => Object.entries(await client.hGetAll(key)).sort().flat(),
  list: (client, key) => client.sendCommand(["LRANGE", key, "0", "-1"]),
  set: async (client, key) => (await client.sMembers(key)).sort(),
};

/** Выполнить команды на одинаковых данных и описать, что получилось. */
async function look(client, given, text) {
  await client.flushDb();
  for (const command of given) await client.sendCommand(command);
  let last = null;
  for (const command of parseCommands(text)) {
    try {
      last = await client.sendCommand(command);
    } catch (error) {
      return { error: `На команду «${command.join(" ")}» Redis ответил ошибкой: ${error.message}` };
    }
  }
  // После MULTI без EXEC соединение остаётся в пачке и на всё отвечает QUEUED.
  if (last === "QUEUED" || /^multi$/i.test(parseCommands(text).at(-1)?.[0] ?? "")) {
    await client.sendCommand(["DISCARD"]);
    return { error: "Пачка MULTI не закончена: после её команд нужна EXEC, иначе они не выполнятся." };
  }
  const keys = {};
  for (const key of (await client.keys("*")).sort()) {
    const type = await client.type(key);
    keys[key] = { value: await READ[type](client, key), ttl: await client.ttl(key) };
  }
  return { last, keys };
}

const short = (value) => (Array.isArray(value) ? value.join(" ") : String(value));

function compare(mine, expected) {
  if (mine.error) return [`  ${mine.error}`];
  const problems = [];
  for (const [key, { value, ttl }] of Object.entries(expected.keys)) {
    const found = mine.keys[key];
    if (!found) problems.push(`  Ключа ${key} нет.`);
    else if (short(found.value) !== short(value)) problems.push(`  В ключе ${key} лежит «${short(found.value)}», а должно быть «${short(value)}».`);
    else if (ttl > 0 && found.ttl < 0) problems.push(`  У ключа ${key} нет срока жизни.`);
    else if (ttl < 0 && found.ttl > 0) problems.push(`  У ключа ${key} появился лишний срок жизни.`);
    else if (Math.abs(ttl - found.ttl) > 5) problems.push(`  Срок ключа ${key} — ${found.ttl} секунд, а нужно ${ttl}.`);
  }
  for (const key of Object.keys(mine.keys)) if (!(key in expected.keys)) problems.push(`  Лишний ключ: ${key}.`);
  if (!problems.length && short(mine.last) !== short(expected.last)) {
    problems.push("  В базе всё верно, а ответ последней команды другой.", `    У вас:     ${short(mine.last)}`, `    Ожидалось: ${short(expected.last)}`);
  }
  return problems.length ? problems : null;
}

export const checkRedis = (task, solution, answer) =>
  withRedis(async (client) => {
    try {
      for (const { what, given } of [{ given: [] }, ...(task.variants ?? [])]) {
        const before = [...parseCommands(task.given ?? ""), ...parseCommands([given].flat().join("\n"))];
        const expected = await look(client, before, solution);
        const problems = compare(await look(client, before, answer), expected);
        if (problems) return what ? [`  Команды сработали, но если ${what}, выйдет не то.`, ...problems] : problems;
      }
      return null;
    } finally {
      await client.flushDb();
    }
  }, 2);
