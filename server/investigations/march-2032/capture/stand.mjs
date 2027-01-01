// Поднимает стенд с нужными часами и достаёт из него вывод. Часы сдвинуты целиком: секунда стенда равна настоящей.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = join(dirname(fileURLToPath(import.meta.url)), "..");
const wait = (ms) => new Promise((done) => setTimeout(done, Math.max(0, ms)));

/** cwd — папка стенда, folder — дело: так названы и папка его программ, и профиль в compose.yaml. */
export function stand({ cwd = here, folder, out, world }) {
  const env = { ...process.env, OUT: out, FOLDER: folder, WORLD: world, CLOCK: "+0s", SCENE: "{}", MSYS_NO_PATHCONV: "1" };
  const docker = (...args) => execFileSync("docker", args, { cwd, env, encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "pipe"] });
  const compose = (...args) => docker("compose", "--profile", folder, ...args);
  const psql = (query, ...options) => compose("exec", "-T", "postgres", "psql", "-X", "-P", "pager=off", ...options, "-U", "postgres", "klyuch", "-c", query);
  const save = (file, text) => { mkdirSync(dirname(join(out, file)), { recursive: true }); writeFileSync(join(out, file), text); };
  return {
    began: 0,
    save,
    clean: () => compose("down", "-v", "--remove-orphans"),
    /** Часы машин покажут scene.from ровно тогда, когда функция вернётся. Программы ждут этой минуты сами: их поднимают заранее. */
    async start(scene, machines) {
      this.began = Date.now() + 25_000;
      env.CLOCK = `+${Math.round((Date.parse(scene.from) - this.began) / 1000)}s`;
      env.SCENE = JSON.stringify(scene);
      compose("up", "-d", "--wait", "postgres");
      await this.until(this.began - 3000);
      compose("up", "-d", "--no-deps", ...machines);
      console.log(`${scene.name}: часы ${env.CLOCK}, снимаем ${scene.seconds} с, опоздали на ${Math.max(0, Date.now() - this.began)} мс`);
    },
    until: (moment) => wait(moment - Date.now()),
    again: (machine) => compose("restart", machine),
    stop: (machines) => compose("rm", "-sf", ...machines),
    logs: (name, machines) => machines.forEach((machine) => save(`${name}/${machine}.log`, compose("logs", "--no-color", "--no-log-prefix", machine))),
    /** Ответ базы столбцами через точку с запятой. */
    sql: (query) => psql(query, "-At", "-F", ";"),
    /** Ответ базы таблицей, как его видит человек. */
    show: (query) => psql(query),
    run: (machine, command) => compose("exec", "-T", machine, "sh", "-c", command),
  };
}
