// Съёмка дела dates-slow.
//   node capture/dates.mjs real|smoke|world <куда писать> [мир] [номер подсети]
// real — пятница, 19 августа 2033 года, с 17:20 до 19:20, без сжатия; последний час «Календарь» занимает четыре ядра и больше.
// smoke — минута с одной копией и двумя: занято одно ядро. world — короткий вечер, девять минут.
// cure — он же, но через сто секунд после удвоения заменяют по очереди копии сервера или «Календаря». Перед наплывом
// нужно тихое время: если гости пришли раньше, чем проснулись все копии, соединения достаются первой.
import { resolve } from "node:path";
import { every, sleep, stand } from "./stand.mjs";

const SCENES = {
  // Гостей в секунду: днём мало, с шести вечера растёт, с половины седьмого больше, чем успевают четыре копии.
  real: { from: 4, to: 8, boot: 50, scaleAt: 90 * 60, seconds: 120 * 60, plan: [[0, 12], [2400, 14], [3900, 62], [4500, 77], [7220, 77]] },
  cure: { from: 4, to: 8, boot: 50, scaleAt: 260, cure: 360, seconds: 640, plan: [[0, 12], [100, 12], [140, 77], [650, 77]] },
  smoke: { from: 1, to: 2, boot: 5, scaleAt: 20, seconds: 62, plan: [[0, 20], [70, 20]] },
  world: { from: 4, to: 8, boot: 50, scaleAt: 260, seconds: 530, plan: [[0, 12], [100, 12], [140, 77], [540, 77]] },
};
const [name, to, given = "real", net = "31"] = process.argv.slice(2);
const scene = SCENES[name];
if (!scene || !to) throw new Error("Нужны прогон (real, smoke или world) и папка");
// У cure вместо мира — чьи копии заменить: server или calendar. limit — никого не заменять, но соединения жить не вечно. Мир там настоящий.
const world = name === "cure" ? "real" : given;
const tag = name === "cure" ? `-cure-${given}` : world === "real" ? "" : `-${world}`;
const s = stand({ project: `zubrilka-s21c-dates${tag}`, subnet: `198.19.${net}.0/24`, out: resolve(to, `dates-${name === "cure" ? tag.slice(1) : `${name}${tag}`}`) });

await s.start();
s.background(["node", "/app/others.mjs"]);
s.apply("calendar.yaml", { BOOT: scene.boot, COPIES: scene.from, WORLD: world, LINK: given === "limit" ? 100 : 0, LIMITS: world === "throttled" ? "{ cpu: 400m, memory: 1536Mi }" : "{ memory: 1536Mi }" });
s.ready("calendar", "server");
s.kubectl("wait", "--for=condition=Available", "apiservice/v1beta1.metrics.k8s.io", "--timeout=90s");
const began = Date.now();
const at = (second) => sleep(Math.max(0, began + second * 1000 - Date.now()));
s.save("about.json", JSON.stringify({ scene: name, world, began: new Date(began).toISOString(), plan: scene.plan }));
s.save("guests.txt", "");
s.background(["node", "/stand/capture/guests.mjs", JSON.stringify(scene.plan), "/out/guests.txt", "819"]);

const copies = async (app) => (await s.later(["kubectl", "get", "pods", "-l", `app=${app}`, "-o", "jsonpath={range .items[*]}{.metadata.name}{'\\n'}{end}"])).split("\n").filter(Boolean);
const meter = every(name === "smoke" ? 15 : 30, async () => {
  const now = new Date().toISOString();
  const pods = (await Promise.all(["calendar", "server"].map(copies))).flat();
  const answers = await Promise.all(pods.map((pod) => s.later(["kubectl", "get", "--raw", `/api/v1/namespaces/prod/pods/${pod}:8080/proxy/metrics`])));
  s.append("counts.jsonl", answers.filter(Boolean).map((text) => `${JSON.stringify({ at: now, ...JSON.parse(text) })}\n`).join(""));
  const usage = JSON.parse((await s.later(["kubectl", "get", "--raw", "/apis/metrics.k8s.io/v1beta1/namespaces/prod/pods"])) || '{"items":[]}');
  s.append("usage.jsonl", `${JSON.stringify({ at: now, items: usage.items.map((i) => [i.metadata.name, i.containers[0].usage.cpu]) })}\n`);
});

// Чужие миры: not-listed — Service запомнил прежние адреса; cold — новые копии читают цены десять минут.
if (world === "not-listed") s.kubectl("patch", "service", "calendar", "--type=json", "-p", '[{"op":"remove","path":"/spec/selector"}]');
if (world === "cold") s.sql("CREATE TABLE late_copies ()");

await at(scene.scaleAt);
s.save("scaled.txt", new Date().toISOString());
s.kubectl("scale", "deployment", "calendar", `--replicas=${scene.to}`);
if (scene.cure) {
  await at(scene.cure);
  s.save("cured.txt", new Date().toISOString());
  if (given !== "limit") s.kubectl("rollout", "restart", "deployment", given);
}
await at(scene.seconds - 12);

// «Сейчас»: всё, что спросил бы дежурный. Вопросы друг от друга не зависят, поэтому задаём их разом, а «руками» — последним.
const names = await copies("calendar");
const look = async (file, args) => s.save(file, `$ ${args.join(" ")}\n${await s.later(args)}`);
await Promise.all([
  look("pods.txt", ["kubectl", "get", "pods", "-l", "app=calendar"]),
  look("pods-wide.txt", ["kubectl", "get", "pods", "-A", "-o", "wide"]),
  look("top.txt", ["kubectl", "top", "pods", "-l", "app=calendar"]),
  look("top-nodes.txt", ["kubectl", "top", "nodes"]),
  look("service.txt", ["kubectl", "describe", "service", "calendar"]),
  look("base.txt", ["psql", "-c", "SELECT application_name AS program, count(*) AS connections, count(*) FILTER (WHERE state = 'active') AS busy FROM pg_stat_activity WHERE datname = 'klyuch' AND pid <> pg_backend_pid() GROUP BY 1 ORDER BY 2 DESC, 1"]),
  look("base-time.txt", ["psql", "-c", "EXPLAIN ANALYZE SELECT from_day, nights FROM bookings WHERE flat_id = 4217 ORDER BY from_day"]),
  ...names.flatMap((pod) => [
    look(`links-${pod}.txt`, ["kubectl", "exec", pod, "--", "netstat", "-tn"]),
    look(`cpu-${pod}.txt`, ["kubectl", "exec", pod, "--", "sh", "-c", "cat /sys/fs/cgroup/cpu.stat 2>/dev/null || cat /sys/fs/cgroup/cpu/cpu.stat"]),
    look(`log-${pod}.txt`, ["kubectl", "logs", pod]),
  ]),
]);
await look("by-hand.txt", ["kubectl", "exec", "deploy/server", "--", "node", "/app/ask.mjs", "16"]);
s.save("ended.txt", new Date().toISOString());
await meter();
s.stop();
console.log(`Готово: ${s.out}`);
