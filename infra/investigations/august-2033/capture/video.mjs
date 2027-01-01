// Съёмка дела video-not-ready.
//   node capture/video.mjs real|smoke|world <куда писать> [мир] [номер подсети]
// real — четверг, 11 августа 2033 года, с 16:00 до 18:45, без сжатия. smoke — один круг за две минуты, ожидание укорочено.
// cure — тот же «Ключ», но через две минуты после загрузки длинного ролика наименьшее число копий поднимают до одной.
// cure-late — наименьшее число поднимают, когда копий уже ноль: успеет ли совет, если опоздать.
// world — короткий ролик и длинный, семнадцать минут: верная причина выключена, включена чужая.
import { resolve } from "node:path";
import { every, sleep, stand } from "./stand.mjs";

/** Загрузки: минута от начала, длина ролика в секундах, мегабайт. В 17:05 «Гавань» загружает десяток разом. */
const DAY = [
  [2.3, 48, 71], [10.4, 380, 590], [31.2, 70, 104],
  ...[72, 95, 385, 55, 432, 121, 66, 351, 83, 104].map((seconds, i) => [65 + i * 0.17, seconds, Math.round(seconds * (1.42 + (i % 4) * 0.06))]),
  [89.1, 58, 88], [91.4, 544, 836],
];
const SCENES = {
  real: { minutes: 165, window: 300, jobs: DAY },
  world: { minutes: 17, window: 300, jobs: [[0.1, 58, 88], [2, 544, 836]] },
  cure: { minutes: 18, window: 300, cure: 4, jobs: [[0.1, 58, 88], [2, 544, 836]] },
  "cure-late": { minutes: 24, window: 300, late: true, jobs: [[0.1, 58, 88], [2, 544, 836]] },
  smoke: { minutes: 2.2, window: 15, jobs: [[0.02, 200, 310]] },
};
const [name, to, world = "real", net = "21"] = process.argv.slice(2);
const scene = SCENES[name];
if (!scene || !to) throw new Error("Нужны прогон (real или smoke) и папка");
const tag = name.startsWith("cure") ? `-${name}` : world === "real" ? "" : `-${world}`;
const s = stand({ project: `zubrilka-s21c-video${tag}`, subnet: `198.19.${net}.0/24`, out: resolve(to, `video-${name}${name.startsWith("cure") ? "" : tag}`) });

await s.start();
s.apply("video.yaml", { WINDOW: scene.window, WORLD: world });
s.kubectl("-n", "kube-system", "rollout", "status", "deploy/scaler", "--timeout=90s");
s.kubectl("wait", "--for=condition=Available", "apiservice/v1beta1.external.metrics.k8s.io", "apiservice/v1beta1.metrics.k8s.io", "--timeout=90s");
const began = Date.now();
s.save("about.json", JSON.stringify({ scene: name, world, began: new Date(began).toISOString(), window: scene.window }));

// Журнал каждой копии пишем с её первой строки: копию уберут, и спросить будет некого.
const seen = new Set();
const pods = every(2, async () => {
  for (const pod of (await s.later(["kubectl", "get", "pods", "-l", "app=video", "--field-selector=status.phase=Running", "-o", "jsonpath={range .items[*]}{.metadata.name} {.spec.nodeName}{'\\n'}{end}"])).split("\n").filter(Boolean)) {
    const [copy, node] = pod.split(" ");
    if (seen.has(copy)) continue;
    seen.add(copy);
    s.append("copies.txt", `${new Date().toISOString()} ${copy} ${node}\n`);
    s.background(["sh", "-c", `kubectl logs -f ${copy} > /out/log-${copy}.txt 2>&1`]);
  }
});
const meter = every(15, async () => {
  const at = new Date().toISOString();
  const [usage, hpa] = await Promise.all([
    s.later(["kubectl", "get", "--raw", "/apis/metrics.k8s.io/v1beta1/namespaces/prod/pods"]),
    s.later(["kubectl", "get", "hpa", "video", "--no-headers"]),
  ]);
  for (const { metadata, timestamp, containers: [c] } of JSON.parse(usage || '{"items":[]}').items) s.append("usage.txt", `${timestamp} ${metadata.name} ${c.usage.cpu} ${c.usage.memory}\n`);
  s.append("hpa.txt", `${at} ${hpa.trim()}\n`);
});

let id = 5021;
for (const [minute, seconds, megabytes] of scene.jobs) {
  await sleep(Math.max(0, began + minute * 60_000 - Date.now()));
  s.sql(`INSERT INTO video_jobs (id, flat_id, seconds, megabytes) VALUES (${id}, ${1000 + (id * 7919) % 20000}, ${seconds}, ${megabytes})`);
  id += 1;
}
if (scene.cure) {
  await sleep(Math.max(0, began + scene.cure * 60_000 - Date.now()));
  s.kubectl("patch", "hpa", "video", "-p", '{"spec":{"minReplicas":1}}');
}
if (scene.late) {
  while ((await s.later(["kubectl", "get", "deploy", "video", "-o", "jsonpath={.spec.replicas}"])).trim() !== "0") await sleep(1000);
  s.kubectl("patch", "hpa", "video", "-p", '{"spec":{"minReplicas":1}}');
  s.save("patched.txt", new Date().toISOString());
}
await sleep(Math.max(0, began + scene.minutes * 60_000 - Date.now()));

s.save("ended.txt", new Date().toISOString());
s.show("pods.txt", ["kubectl", "get", "pods", "-l", "app=video"]);
s.show("pods-wide.txt", ["kubectl", "get", "pods", "-A", "-o", "wide"]);
s.show("describe-hpa.txt", ["kubectl", "describe", "hpa", "video"]);
s.show("events.txt", ["kubectl", "get", "events", "--sort-by=.metadata.creationTimestamp"]);
s.show("events-nodes.txt", ["kubectl", "get", "events", "-A", "--field-selector", "involvedObject.kind=Node"]);
s.show("nodes.txt", ["kubectl", "get", "nodes"]);
s.show("describe-pod.txt", ["kubectl", "describe", "pods", "-l", "app=video"]);
s.save("events.json", s.quiet(["kubectl", "get", "events", "-o", "json"]));
s.save("jobs.tsv", s.sql("SELECT id, flat_id, seconds, megabytes, added_at, owner, seen_at, attempts, done_at FROM video_jobs ORDER BY id"));
s.save("attempts.tsv", s.sql("SELECT job_id, attempt, copy, taken_at, seen_at, percent FROM video_attempts ORDER BY taken_at"));
await Promise.all([pods(), meter()]);
s.stop();
console.log(`Готово: ${s.out}`);
