// Общее для съёмок: поднять кластер, применить описания, выполнить команду на ноутбуке дежурного, сохранить вывод.
import { execFile, spawn, spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const HERE = resolve(import.meta.dirname, "..");
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export function stand({ project, subnet, out }) {
  mkdirSync(out, { recursive: true });
  const env = { ...process.env, MSYS_NO_PATHCONV: "1", COMPOSE_PROJECT_NAME: project, SUBNET: subnet, OUT: out };
  const compose = (args, options = {}) => spawnSync("docker", ["compose", ...args], { cwd: HERE, env, encoding: "utf8", maxBuffer: 1 << 29, ...options });
  const laptop = (args, options) => {
    const r = compose(["exec", "-T", "laptop", ...args], options);
    if (r.status) throw new Error(`${args.join(" ").slice(0, 200)}: ${r.stderr}`);
    return r.stdout.replaceAll("\r", "");
  };
  const quiet = (args) => { try { return laptop(args); } catch (error) { append("errors.txt", `${new Date().toISOString()} ${error.message}\n`); return ""; } };
  /** То же, но съёмка не ждёт ответа: замеры не должны задерживать друг друга. */
  const later = (args) => new Promise((done) => execFile("docker", ["compose", "exec", "-T", "laptop", ...args], { cwd: HERE, env, maxBuffer: 1 << 28 }, (error, text) => {
    if (error) append("errors.txt", `${new Date().toISOString()} ${error.message.slice(0, 300)}\n`);
    done(error ? "" : text.replaceAll("\r", ""));
  }));
  const save = (name, text) => writeFileSync(join(out, name), text);
  const append = (name, text) => appendFileSync(join(out, name), text);
  const kubectl = (...args) => laptop(["kubectl", ...args]);
  /** Команда и её ответ, как на экране. */
  const show = (name, args) => save(name, `$ ${args.join(" ")}\n${quiet(args)}`);

  return {
    out, compose, laptop, quiet, later, save, append, kubectl, show,
    sql: (text) => laptop(["psql", "-At", "-F", "\t", "-c", text]),
    background: (args) => spawn("docker", ["compose", "exec", "-T", "laptop", ...args], { cwd: HERE, env, stdio: "ignore" }),
    async start() {
      compose(["down", "-v"]);
      const up = compose(["up", "-d"]);
      if (up.status) throw new Error(up.stderr);
      for (let i = 0; ; i += 1) {
        const r = compose(["exec", "-T", "laptop", "kubectl", "get", "nodes", "--no-headers"]);
        if ((r.stdout.match(/ Ready /g) ?? []).length === 6) break;
        if (i > 90) throw new Error(`Кластер не поднялся: ${r.stderr}`);
        await sleep(1000);
      }
      kubectl("create", "namespace", "prod");
    },
    apply(file, vars) {
      const db = spawnSync("docker", ["inspect", `${project}-postgres-1`, "--format", "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}"], { encoding: "utf8" }).stdout.trim();
      const all = { DB: db, ...vars };
      const text = readFileSync(join(HERE, "manifests", file), "utf8").replace(/\$([A-Z]+)\b/g, (_, name) => { if (!(name in all)) throw new Error(`Нет значения ${name}`); return all[name]; });
      laptop(["kubectl", "apply", "-f", "-"], { input: text });
    },
    ready: (...names) => names.forEach((n) => kubectl("rollout", "status", `deploy/${n}`, "--timeout=180s")),
    stop: () => compose(["down", "-v"]),
  };
}

/** every(секунд, дело): замер повторяют, пока не остановят; следующий не начинают раньше конца прошлого. */
export function every(seconds, task) {
  let on = true;
  const done = (async () => { while (on) { const from = Date.now(); await task(); await sleep(Math.max(0, seconds * 1000 - (Date.now() - from))); } })();
  return () => { on = false; return done; };
}
