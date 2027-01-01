// Соединения с базой: программа держит их открытыми и раздаёт запросам по очереди.
import net from "node:net";
import { say } from "./common.mjs";

export function connect({ host, name, password, size }) {
  const [address, port = "5432"] = host.split(":");
  const free = [];
  const waiting = [];
  let live = 0;
  let next = 0;

  function open() {
    const pending = new Map();
    const socket = net.connect(Number(port), address);
    let rest = "";
    let last = "база закрыла соединение";
    let loggedIn = false;
    const ask = (op, data = {}) => new Promise((resolve, reject) => {
      next += 1;
      pending.set(next, { resolve, reject });
      socket.write(`${JSON.stringify({ id: next, op, ...data })}\n`);
    });
    socket.setEncoding("utf8").on("connect", async () => {
      try {
        await ask("login", { name, password });
        live += 1;
        loggedIn = true;
        give({ ask });
      } catch (error) {
        say(`база не пустила: ${error.message}`);
      }
    });
    socket.on("data", (chunk) => {
      const lines = (rest + chunk).split("\n");
      rest = lines.pop();
      for (const line of lines) {
        const { id, error, ...data } = JSON.parse(line);
        if (error) last = error;
        const call = pending.get(id);
        pending.delete(id);
        if (error) call?.reject(new Error(error));
        else call?.resolve(data);
      }
    });
    socket.on("error", (error) => { last = error.message; });
    socket.on("close", () => {
      pending.forEach(({ reject }) => reject(new Error(last)));
      const index = free.findIndex((line) => line.ask === ask);
      if (index >= 0) free.splice(index, 1);
      if (loggedIn) live -= 1;
      setTimeout(open, 1000);
    });
  }
  function give(line) {
    const next = waiting.shift();
    if (next) next(line);
    else free.push(line);
  }
  for (let i = 0; i < size; i += 1) open();

  return {
    get ready() { return live > 0; },
    async ask(op, data) {
      const line = free.shift() ?? (await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiting.splice(waiting.indexOf(take), 1);
          reject(new Error("нет свободного соединения с базой"));
        }, 5000);
        const take = (value) => { clearTimeout(timer); resolve(value); };
        waiting.push(take);
      }));
      try {
        return await line.ask(op, data);
      } finally {
        give(line);
      }
    },
  };
}
