// Задания для MongoDB: файл 1.js с командами, как в консоли mongosh: db.apartments.find({ … }).
// Команды выполняет обычный драйвер, поэтому доступны только те, что нужны урокам. Проверка работает на копии коллекций.
import { compileFunction } from "node:vm";
import { inspect } from "node:util";
import { explainDifference } from "./compare.mjs";
import { withMongo } from "./stores.mjs";
import { WORK_DB } from "./db.mjs";

const CHECK_DB = `${WORK_DB}_check`;
const READS = new Set(["find", "aggregate", "findOne", "countDocuments", "estimatedDocumentCount", "distinct", "getIndexes"]);
const WRITES = new Set([
  "insertOne", "insertMany", "updateOne", "updateMany", "replaceOne", "deleteOne", "deleteMany", "createIndex", "dropIndex", "findOneAndUpdate", "drop",
]);
const CURSOR = new Set(["sort", "limit", "skip", "project", "hint", "explain", "toArray", "pretty", "count"]);

/** Команда не выполняется сразу, а встаёт в очередь: так они идут по порядку и без await, как в mongosh. */
function makeShell(db) {
  const queue = [];
  const add = (collection, method, args) => {
    const step = { collection, method, args, chain: [] };
    queue.push(step);
    const cursor = new Proxy({}, {
      get: (_, name) => {
        if (typeof name !== "string" || name === "then") return undefined;
        if (!CURSOR.has(name)) throw new Error(`После ${method}() нельзя вызвать ${name}(): лаборатория этого не умеет. Попробуйте в консоли mongosh.`);
        return (...more) => {
          step.chain.push([name, more]);
          return cursor;
        };
      },
    });
    return cursor;
  };
  const collection = (name) => new Proxy({}, {
    get: (_, method) => {
      if (typeof method !== "string") return undefined;
      if (!READS.has(method) && !WRITES.has(method)) throw new Error(`Команды db.${name}.${method}() лаборатория не знает. Проверьте название или попробуйте в консоли mongosh.`);
      return (...args) => add(name, method, args);
    },
  });
  const shell = new Proxy({ getCollection: collection, createCollection: (name, options) => add(name, "createCollection", [options]) }, {
    get: (own, name) => own[name] ?? (typeof name === "string" ? collection(name) : undefined),
  });
  return { shell, queue, run: (step) => execute(db, step) };
}

async function execute(db, { collection: name, method, args, chain }) {
  const collection = db.collection(name);
  if (method === "createCollection") return { reply: { ok: 1, name: (await db.createCollection(name, ...args)).collectionName } };
  if (method === "getIndexes") return { reply: await collection.indexes() };
  if (method === "drop") return { reply: await collection.drop() };
  // В mongosh второй аргумент — какие поля показать, а у драйвера он внутри настроек.
  if (method === "findOne") return { docs: [await collection.findOne(args[0] ?? {}, { projection: args[1] })] };
  if (method !== "find" && method !== "aggregate") {
    const reply = await collection[method](...args);
    return READS.has(method) ? { docs: Array.isArray(reply) ? reply.map((value) => ({ value })) : [{ value: reply }] } : { reply };
  }
  const cursor = method === "find" ? collection.find(args[0] ?? {}, { projection: args[1] }) : collection.aggregate(...args);
  let explained = false;
  for (const [step, values] of chain) {
    if (step === "explain") explained = true;
    else if (step === "count") return { docs: [{ value: await collection.countDocuments(args[0] ?? {}) }] };
    else if (step !== "toArray" && step !== "pretty") cursor[step](...values);
  }
  if (explained) return { reply: summary(await cursor.explain("executionStats")) };
  return { docs: await cursor.toArray() };
}

/** Из длинного плана — то, что смотрит урок. */
function summary(plan) {
  const stats = plan.executionStats ?? plan.stages?.[0]?.$cursor?.executionStats;
  return { найдено: stats?.nReturned, "просмотрено документов": stats?.totalDocsExamined, "просмотрено записей индекса": stats?.totalKeysExamined };
}

/** Выполнить файл. Ответ — то, что вернула последняя читающая команда. */
async function runScript(db, code, onStep = () => {}) {
  const { shell, queue, run } = makeShell(db);
  compileFunction(code, ["db"], { filename: "файл" })(shell);
  let docs = null;
  for (const step of queue) {
    const result = await run(step);
    onStep(step, result);
    if (result.docs) docs = result.docs;
  }
  return docs;
}

const explainError = (error) => `  ${error.name === "SyntaxError" ? "Файл не читается как JavaScript" : "MongoDB ответила ошибкой"}: ${error.message}`;

/** lab run: команды по очереди, как в mongosh; длинный список обрезан. */
export const runMongo = (code) =>
  withMongo(async (db) => {
    try {
      await runScript(db, code, (step, { docs, reply }) => {
        console.log(`> db.${step.collection}.${step.method}(…)`);
        const show = (value) => console.log(inspect(value, { depth: 6, colors: process.stdout.isTTY, breakLength: 100 }));
        if (!docs) return show(reply);
        docs.slice(0, 20).forEach(show);
        console.log(docs.length > 20 ? `…показаны первые 20 из ${docs.length}` : `документов: ${docs.length}`);
      });
      return true;
    } catch (error) {
      console.log(explainError(error));
      return false;
    }
  });

/** Документ с полями в любом порядке — одна и та же строка. */
const canonical = (value) =>
  Array.isArray(value) ? value.map(canonical)
  : value && typeof value === "object" && !(value instanceof Date) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, canonical(v)]))
  : value;

/** Документы — в вид, который умеет сравнивать compare.mjs: одна строка на документ. */
const toResult = (docs) => ({ fields: [{ name: "документ" }], rows: docs.map((doc) => [JSON.stringify(canonical(doc))]) });

function compareDocs(mine, expected, task) {
  if (!mine) return ["  Файл ничего не показал: последней должна быть команда, которая читает данные."];
  const difference = explainDifference(toResult(mine), toResult(expected), task);
  return difference?.map((line) => line.replaceAll("строка", "документ").replaceAll("строки", "документа").replaceAll("строк", "документов")
    .replace("Строки верные", "Документы верные").replace("посмотрите на ORDER BY", "посмотрите на sort")) ?? null;
}

/** Копия нужных коллекций: задание может что-то менять, а отката в MongoDB у одиночного сервера нет. */
async function makeCopy(db, copy) {
  for (const [name, filter] of Object.entries(copy)) {
    await db.collection(name).aggregate([{ $match: filter }, { $out: { db: CHECK_DB, coll: name } }]).toArray();
  }
}

export async function checkMongo(task, solution, answer) {
  if (task.state) return withMongo(async (db) => {
    const problems = await task.state(db);
    return problems.length ? problems.map((problem) => `  ${problem}`) : null;
  });
  return withMongo(async (db) => {
    const copy = db.client.db(CHECK_DB);
    try {
      for (const { what, change } of [{}, ...(task.variants ?? [])]) {
        const attempt = async (code) => {
          await copy.dropDatabase();
          await makeCopy(db, task.copy);
          // Данные ученика могли измениться в прошлых заданиях: приводим нужные документы к одному виду.
          await task.given?.(copy);
          await change?.(copy);
          const docs = await runScript(copy, code);
          return task.probe ? await task.probe(copy) : docs;
        };
        const expected = await attempt(solution);
        let mine;
        try {
          mine = await attempt(answer);
        } catch (error) {
          return [...(what ? [`  Если ${what}:`] : []), explainError(error)];
        }
        const problems = compareDocs(mine, expected, task);
        if (problems) return [...(what ? [`  На нынешних данных всё сошлось, но если ${what}, выйдет не то.`] : task.probe ? ["  Команда выполнилась, но в базе не то, что нужно."] : []), ...problems];
      }
      return null;
    } finally {
      await copy.dropDatabase();
    }
  });
}

/** Сколько документов просмотрел запрос — для заданий про индекс. */
export async function examinedDocs(db, name, filter, sort) {
  const cursor = db.collection(name).find(filter);
  if (sort) cursor.sort(sort);
  const plan = await cursor.explain("executionStats");
  return { ...summary(plan), sorts: JSON.stringify(plan.queryPlanner.winningPlan).includes('"SORT"') };
}
