// Запросы к базе. Маленькая замена библиотеке postgres: в настоящем проекте берут её.
//
//   const dishes = await sql`select id, name from dishes where customer = ${customer}`;
//   await transaction(async (sql) => { await sql`insert …`; await sql`insert …`; });
//
// Значения уходят в базу отдельно от текста запроса, поэтому кавычки в них ничего не ломают.
import net from "node:net";

const LIMIT = 5; // столько соединений держим одновременно
const free = [];
const queue = [];
let opened = 0;

const tag = (line) => (parts, ...values) => line.query(parts.reduce((text, part, i) => `${text}$${i}${part}`), values);

export const sql = (parts, ...values) => withLine((line) => tag(line)(parts, ...values));

/** Всё внутри запишется целиком или не запишется совсем. */
export const transaction = (work) => withLine(async (line) => {
  await line.query("begin");
  try {
    const result = await work(tag(line));
    await line.query("commit");
    return result;
  } catch (error) {
    if (line.alive) await line.query("rollback");
    throw error;
  }
});

async function withLine(work) {
  const line = await take();
  try {
    return await work(line);
  } finally {
    if (line.alive) free.push(line);
    else opened -= 1;
    wake();
  }
}
async function take() {
  while (free.length > 0) {
    const line = free.pop();
    if (line.alive) return line;
    opened -= 1;
  }
  if (opened >= LIMIT) return new Promise((done, fail) => queue.push({ done, fail }));
  opened += 1;
  try { return await connect(); } catch (error) { opened -= 1; wake(); throw error; }
}
function wake() {
  const next = queue.shift();
  if (next) take().then(next.done, next.fail);
}

// Дальше — разговор с Postgres на его языке.
const message = (type, ...pieces) => {
  const body = Buffer.concat(pieces.map((piece) => (typeof piece === "string" ? Buffer.from(`${piece}\0`) : piece)));
  const head = Buffer.alloc(type ? 5 : 4);
  if (type) head.write(type);
  head.writeInt32BE(body.length + 4, type ? 1 : 0);
  return Buffer.concat([head, body]);
};
const int16 = (...numbers) => { const buffer = Buffer.alloc(numbers.length * 2); numbers.forEach((n, i) => buffer.writeInt16BE(n, i * 2)); return buffer; };
const int32 = (n) => { const buffer = Buffer.alloc(4); buffer.writeInt32BE(n); return buffer; };
const toText = (value) => (value !== null && typeof value === "object" && !(value instanceof Date) ? JSON.stringify(value) : value instanceof Date ? value.toISOString() : String(value));
const fromText = { 16: (text) => text === "t", 20: Number, 21: Number, 23: Number, 701: Number, 1700: Number, 114: JSON.parse, 3802: JSON.parse };

function connect({ PGHOST = "base", PGPORT = "5432", PGUSER = "duty", PGDATABASE = "breakfast" } = process.env) {
  return new Promise((done, fail) => {
    const socket = net.connect(Number(PGPORT), PGHOST);
    const line = { alive: true, query, close: () => socket.destroy() };
    let current = { done: () => done(line), fail };
    let rest = Buffer.alloc(0);
    let columns = [];
    let rows = [];
    let problem = null;

    function query(text, values = []) {
      return new Promise((done, fail) => {
        if (!line.alive) return fail(new Error("Соединение с базой оборвалось"));
        current = { done, fail };
        [columns, rows, problem] = [[], [], null];
        const bound = values.flatMap((value) => {
          if (value === null || value === undefined) return [int32(-1)];
          const bytes = Buffer.from(toText(value));
          return [int32(bytes.length), bytes];
        });
        socket.write(Buffer.concat([
          message("P", "", text, int16(0)), message("B", "", "", int16(0, values.length), ...bound, int16(0)),
          message("D", Buffer.from("P"), ""), message("E", "", int32(0)), message("S"),
        ]));
      });
    }
    function lost(error) {
      if (!line.alive) return;
      line.alive = false;
      current.fail(new Error(`База не отвечает: ${error?.code ?? "соединение оборвалось"}`));
    }
    function hear(type, body) {
      if (type === "T") {
        columns = [];
        for (let i = 0, at = 2; i < body.readInt16BE(0); i += 1) {
          const end = body.indexOf(0, at);
          columns.push({ name: body.toString("utf8", at, end), type: body.readInt32BE(end + 7) });
          at = end + 19;
        }
      } else if (type === "D") {
        const row = {};
        let at = 2;
        for (const { name, type: kind } of columns) {
          const size = body.readInt32BE(at);
          at += 4;
          const text = size < 0 ? null : body.toString("utf8", at, at + size);
          row[name] = text === null ? null : (fromText[kind]?.(text) ?? text);
          at += Math.max(size, 0);
        }
        rows.push(row);
      } else if (type === "E") {
        const fields = Object.fromEntries(body.toString("utf8").split("\0").filter(Boolean).map((field) => [field[0], field.slice(1)]));
        problem = Object.assign(new Error(fields.M), { code: fields.C });
        if (fields.V === "FATAL") lost({ code: fields.M });
      } else if (type === "Z") {
        if (problem) current.fail(problem);
        else current.done(rows);
      }
    }
    socket.on("connect", () => socket.write(message("", int32(196608), "user", PGUSER, "database", PGDATABASE, Buffer.from([0]))));
    socket.on("error", lost);
    socket.on("close", () => lost());
    socket.on("data", (chunk) => {
      rest = Buffer.concat([rest, chunk]);
      while (rest.length >= 5 && rest.length >= rest.readInt32BE(1) + 1) {
        const end = rest.readInt32BE(1) + 1;
        hear(String.fromCharCode(rest[0]), rest.subarray(5, end));
        rest = rest.subarray(end);
      }
    });
  });
}
