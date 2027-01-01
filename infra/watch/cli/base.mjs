// base stop, base start, base status — живая база, как служба на сервере.
import { door, until } from "./world.mjs";

const [command] = process.argv.slice(2);
if (command === "stop") {
  await door("base", "/stop");
  console.log("База остановлена.");
} else if (command === "start") {
  await door("base", "/start");
  const up = await until(async () => (await door("base")).ready, 15_000, 200);
  console.log(up ? "База работает." : `База не запустилась. Вот что она сказала:\n${(await door("base")).said.trim().split("\n").slice(-6).join("\n")}`);
  if (!up) process.exitCode = 1;
} else if (command === "status") {
  const { ready, said } = await door("base");
  console.log(ready ? "База работает." : `База не работает.\n${said.trim().split("\n").slice(-4).join("\n")}`);
} else console.log("Команды: base start, base stop, base status");
process.exit();
