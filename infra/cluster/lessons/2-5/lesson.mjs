import { base, copies, crowd, deploy, morning, restartsOf, settle, tell } from "../../cli/cluster.mjs";
import { FLOWS } from "../../cli/guests.mjs";
import { describe, getJson, kubectl, sleep, step, until, visit } from "../../cli/world.mjs";

const wanted = async (app) => (await getJson(["deployment", app, "-n", "tours"])).spec.replicas;
const readyOf = async (app) => (await copies(app)).filter(({ ready }) => ready).length;
/**
 * Ждём, пока готовых копий станет need: { enough, now }. Число пишем при каждой перемене. За limit не успели, но кластер
 * копии прибавляет или хотя бы заказал — компьютер медленный, ждём до longest. Не заказал — ждать дольше незачем.
 */
async function growth(app, need, limit, longest = limit) {
  const began = Date.now();
  let first;
  let now;
  let patient = false;
  await until(async () => {
    const shown = now;
    now = await readyOf(app);
    first ??= now;
    if (now !== shown) step(`  копий ${app}: ${now}`);
    if (now >= need || Date.now() - began < limit) return now >= need;
    if (now <= first && (await wanted(app)) <= first) return true;
    if (!patient && longest > limit) step(`  Копий готово ${now}, нужно ${need}, новые ещё запускаются. Жду дальше…`);
    patient = true;
    return false;
  }, longest, 1000);
  return { enough: now >= need, now };
}
/** Страница открывается. Копии только что запустились, на занятом компьютере первый ответ приходит не сразу. */
const opens = async (path) => (await until(async () => (await visit(path)).status === 200, 20_000)) !== null;
/** Сколько шли гости, словами: срок ожидания зависит от того, прибавлялись ли копии. */
const waited = (from) => (Date.now() - from > 120_000 ? "больше двух минут" : "больше минуты");
const failed = (answers) => answers.filter(({ status }) => status !== 200);
const scalingOf = async (app) => (await getJson(["hpa", "-n", "tours"])).items.find(({ spec }) => spec.scaleTargetRef.name === app);
const share = (answers) => Math.round((failed(answers).length / Math.max(1, answers.length)) * 100);
/** Шесть секунд потока почти без ошибок. Не вышло — ждём ещё: после роста копий очередь рассасывается не сразу. */
async function calm(all, tries) {
  let part = [];
  for (let i = 0; i < tries; i += 1) {
    const from = all.length;
    await sleep(6000);
    part = all.slice(from);
    if (share(part) <= 2) break;
  }
  return part;
}
/** Соединений у базы 60, десять из них нужны бухгалтерии. */
const FOR_API = 50;

export default {
  title: "Гостей много, копий мало",
  ready: "Пустить гостей: lab guests price, в соседнем окне — kubectl get hpa. Файлы — в ~/tours.",
  tasks: [
    {
      note: "Пускаю вечерний поток к price, это до двух минут, на медленном компьютере дольше…",
      async probe() {
        if (!(await opens(FLOWS.price))) return "Цена не открывается, пускать гостей рано.";
        const quiet = await wanted("price");
        if (quiet > 3) return `Гостей ещё нет, а копий price уже ${quiet}. Держать их весь день незачем: за каждую платят.`;
        let grown;
        let long = "";
        let last = [];
        const answers = await crowd(FLOWS.price, 100, async (all) => {
          step("Гости идут. Жду, пока копий price станет хотя бы четыре…");
          const from = Date.now();
          grown = await growth("price", 4, 75_000, 150_000);
          long = waited(from);
          if (!grown.enough) return;
          step("Копий хватает. Жду, пока прекратятся ошибки…");
          // Четыре копии справляются впритык, остальные ещё подходят. Ждём не срок, а шесть секунд подряд без ошибок.
          for (const end = Date.now() + 75_000; Date.now() < end;) {
            const from = all.length;
            await sleep(6000);
            last = all.slice(from);
            if (share(last) <= 2) return;
          }
        });
        if (!grown.enough) {
          const hpa = await scalingOf("price");
          return `Гости шли ${long}, а копий price ${grown.now}, хотя нужно хотя бы четыре. Ошибку увидели ${share(answers)} % гостей.${hpa ? "" : " Автомасштабирования для price в кластере нет."}`;
        }
        if (share(last) > 2) return `Копий стало ${await readyOf("price")}, но и после этого ошибку видят ${share(last)} % гостей.`;
        return null;
      },
      wrong: [
        { name: "много копий навсегда", edit: `manifests/price.yaml
-  replicas: 2
+  replicas: 6

manifests/scaling.yaml
 # Цены
 apiVersion: autoscaling/v2
 kind: HorizontalPodAutoscaler
 metadata:
   name: price
 spec:
   scaleTargetRef:
     apiVersion: apps/v1
     kind: Deployment
     name: price
-  minReplicas: 2
+  minReplicas: 6` },
        { name: "заявка такая большая, что цель недостижима", edit: `manifests/price.yaml
             requests:
+              cpu: 400m
               memory: 64Mi` },
        { name: "подняли только потолок", edit: `manifests/scaling.yaml
-  maxReplicas: 6
+  maxReplicas: 12` },
        { name: "снизили цель, заявки нет", edit: `manifests/scaling.yaml
     name: price
   minReplicas: 2
   maxReplicas: 6
   metrics:
     - type: Resource
       resource:
         name: cpu
         target:
           type: Utilization
-          averageUtilization: 50
+          averageUtilization: 20` },
      ],
      right: [
        { name: "заявка вдвое меньше", edit: `manifests/price.yaml
             requests:
+              cpu: 50m
               memory: 64Mi` },
        { name: "заявка с запасом", edit: `manifests/price.yaml
             requests:
+              cpu: 150m
               memory: 64Mi` },
        { name: "цель в тысячных ядра, а не в процентах", edit: `manifests/scaling.yaml
     name: price
   minReplicas: 2
   maxReplicas: 6
   metrics:
     - type: Resource
       resource:
         name: cpu
         target:
-          type: Utilization
-          averageUtilization: 50
+          type: AverageValue
+          averageValue: 35m` },
      ],
    },
    {
      note: "Запускаю deploy.sh посреди вечера и днём, это до двух минут, на медленном компьютере дольше…",
      async probe() {
        // Сначала вечер: если решали и задание 1, копии после него ещё на месте и растить их заново не нужно.
        let evening = 0;
        let long = "";
        let least = Infinity;
        const answers = await crowd(FLOWS.price, 100, async () => {
          step("Вечер, гости идут. Жду, пока копий price прибавится…");
          const from = Date.now();
          const grown = await growth("price", 4, 100_000, 175_000);
          long = waited(from);
          if (!grown.enough) return;
          // Обычно приходит и пятая. С заявкой побольше хватает четырёх, и это тоже верно.
          await growth("price", 5, 30_000);
          await sleep(3000);
          evening = await wanted("price");
          step("Запускаю deploy.sh посреди вечера и слежу за числом копий…");
          const rolling = deploy({ wait: "30s" });
          for (const end = Date.now() + 12_000; Date.now() < end; await sleep(300)) least = Math.min(least, await wanted("price"));
          await rolling;
        });
        if (evening === 0) return `Гости шли ${long}, а четырёх копий price так и не набралось. Ошибку увидели ${share(answers)} %. Сначала задание 1.`;
        // Пять копий кластер и сам мог убавить на одну. А четыре — это уже меньше некуда, столько нужно гостям.
        if (least < Math.max(4, evening - 1)) return `Вечер, копий price ${evening}. Запустили deploy.sh, и их стало ${least}, посреди потока гостей.`;
        // День — на чистом кластере: о вечерних гостях он помнит ещё минуту и возвращает копии, убранные руками.
        step("Теперь день. Убираю всё и запускаю deploy.sh, гостей нет…");
        await morning({ wait: "30s" });
        const day = await wanted("price");
        if (day > 3 && (await scalingOf("price"))?.spec.minReplicas > 3) return `Вечером копии на месте. Но и без гостей их ${day}: меньше не разрешает автомасштабирование. Сначала задание 1.`;
        if (day > 3) return `Гостей нет, а выкатка подняла копии price до ${day}.`;
        await settle();
        return null;
      },
      wrong: [
        { name: "вписали в файл наибольшее число", edit: `manifests/price.yaml
-  replicas: 2
+  replicas: 6` },
        { name: "вписали среднее", edit: `manifests/price.yaml
-  replicas: 2
+  replicas: 3` },
        { name: "подняли наименьшее число у автомасштабирования", edit: `manifests/scaling.yaml
     name: price
-  minReplicas: 2
+  minReplicas: 3` },
      ],
    },
    {
      note: "Пускаю гостей к api, 110 запросов в секунду, и посреди потока заменяю копии, это до двух минут…",
      async probe() {
        if (!(await opens(FLOWS.api))) return "Свободные места не открываются, пускать гостей рано.";
        await base("forget");
        let last = [];
        let during = [];
        let most = 0;
        const connections = Number((await kubectl(["exec", "-n", "tours", "deploy/api", "--", "printenv", "BASE_CONNECTIONS"])).out) || 5;
        await crowd(FLOWS.api, 110, async (all) => {
          step("Гости идут. Жду, пока копий api станет столько, сколько разрешает потолок…");
          // Дошли до потолка — дальше расти некуда. Не дошли за 45 секунд — сколько займут остальные, посчитаем ниже.
          await growth("api", (await scalingOf("api"))?.spec.maxReplicas ?? Infinity, 45_000);
          await growth("api", 5, 30_000);
          await calm(all, 3);
          most = await wanted("api");
          step("Заменяю копии api, гости не уходят…");
          const before = all.length;
          await kubectl(["rollout", "restart", "deployment", "api"]);
          await kubectl(["rollout", "status", "deployment", "api", "--timeout=60s"], { limit: 70 });
          await sleep(3000);
          during = all.slice(before);
          await sleep(2000);
          last = await calm(all, 3);
          most = Math.max(most, await wanted("api"));
        });
        const { refused, peak } = await base("state");
        const count = await readyOf("api");
        const top = (await scalingOf("api"))?.spec.maxReplicas ?? most;
        if (refused > 0) return `Рабочих копий api — ${count}, а на время замены их ещё больше. Соединений не хватило, база отвечала «соединений больше нет». Отказов — ${refused}.`;
        if (peak > FOR_API) return `База никому не отказала, но во время замены копий соединений было занято ${peak} из 60: рабочих копий ${most}, а вместе с уходящими и новыми их было ${Math.round(peak / connections)}. Бухгалтерии нужно десять, и столько уже не осталось.`;
        if (share(during) > 10 && count >= 5) return `Соединений хватило. Но пока копии api заменяли, ошибку увидели ${share(during)} % гостей: работать было почти некому.`;
        if (share(last) > 3) return `Соединений хватило. Но копий api ${count}, и они не справляются: ошибку видят ${share(last)} % гостей.`;
        // Сегодня копий хватило меньше потолка. Завтра гостей придёт больше, и копии дойдут до него.
        const full = peak + Math.max(0, top - most) * connections;
        if (full > FOR_API) return `Сегодня копий api набралось ${most}, и соединений хватило. Но потолок — ${top}. Придёт гостей побольше, копии дойдут до него, и на замене понадобится соединений: ${full}. А можно ${FOR_API}.`;
        return null;
      },
      wrong: [
        { name: "потолок посчитали без выкатки", edit: `manifests/scaling.yaml
-  maxReplicas: 20
+  maxReplicas: 10` },
        { name: "потолок верный, а замену копий не поменяли", edit: `manifests/scaling.yaml
-  maxReplicas: 20
+  maxReplicas: 6` },
        { name: "потолок впритык, а меняют всех сразу", edit: `manifests/scaling.yaml
-  maxReplicas: 20
+  maxReplicas: 10

manifests/api.yaml
   name: api
 spec:
+  strategy:
+    type: Recreate
   selector:
     matchLabels:` },
        { name: "потолок опустили слишком низко", edit: `manifests/scaling.yaml
-  maxReplicas: 20
+  maxReplicas: 3` },
        { name: "потолок подняли", edit: `manifests/scaling.yaml
-  maxReplicas: 20
+  maxReplicas: 40` },
        { name: "потолок прежний, а копий меньше только из-за заявки", edit: `manifests/api.yaml
-              cpu: 50m
+              cpu: 100m

manifests/api.yaml
   name: api
 spec:
+  strategy:
+    rollingUpdate:
+      maxSurge: 0
+      maxUnavailable: 1
   selector:
     matchLabels:` },
        { name: "соединений на копию стало больше", edit: `manifests/api.yaml
-              value: "5"
+              value: "10"` },
      ],
      right: [
        { name: "семь копий, замена по одной", edit: `manifests/scaling.yaml
-  maxReplicas: 20
+  maxReplicas: 7

manifests/api.yaml
   name: api
 spec:
+  strategy:
+    rollingUpdate:
+      maxSurge: 0
+      maxUnavailable: 1
   selector:
     matchLabels:` },
        { name: "пять копий: гости ждут дольше, но ответ получают", edit: `manifests/scaling.yaml
-  maxReplicas: 20
+  maxReplicas: 5

manifests/api.yaml
   name: api
 spec:
+  strategy:
+    rollingUpdate:
+      maxSurge: 0
+      maxUnavailable: 1
   selector:
     matchLabels:` },
        { name: "копиям дали по два соединения", edit: `manifests/api.yaml
-              value: "5"
+              value: "2"

manifests/scaling.yaml
-  maxReplicas: 20
+  maxReplicas: 10` },
      ],
    },
    {
      note: "Усыпляю базу на полминуты посреди потока, потом подвешиваю одну копию. Это до полутора минут…",
      async probe() {
        if ((await until(async () => (await readyOf("api")) >= 2, 15_000)) === null) return "Копии api не готовы принимать гостей.";
        const before = await restartsOf("api");
        const names = (await copies("api")).map(({ name }) => name);
        let healed = null;
        await crowd(FLOWS.api, 30, async () => {
          await sleep(2000);
          step("База замолчала на полминуты. Слежу, не перезапускаются ли копии api…");
          await base("sleep?ms=30000");
          await sleep(34_000);
          healed = await until(async () => (await visit(FLOWS.api)).status === 200, 15_000);
        });
        const now = await copies("api");
        const added = now.filter(({ name }) => names.includes(name)).reduce((sum, { restarts }) => sum + restarts, 0) - before;
        if (added > 0) return `База задумалась на полминуты, и за это время копии api перезапустились: ${added}. Базу это не разбудило, а гости ждали дольше.`;
        if (healed === null) return "База уже проснулась, а api так и не пришёл в себя.";
        const [victim] = now.filter(({ ready }) => ready);
        step("База проснулась. Подвешиваю одну копию api и жду, пока её перезапустят…");
        await tell(victim.name, "hang");
        const restarted = async () => (await copies("api")).every(({ name, restarts }) => name !== victim.name || restarts > victim.restarts);
        if ((await until(restarted, 25_000)) === null) return `Заминку базы копии пережили. Но мы подвесили одну из них, и за 25 секунд её никто не перезапустил.`;
        return null;
      },
      wrong: [
        { name: "дали живости больше попыток", edit: `manifests/api.yaml
-            failureThreshold: 3
+            failureThreshold: 60` },
        { name: "проверку живости убрали", edit: `manifests/api.yaml
-          livenessProbe:
-            httpGet:
-              path: /health/full
-              port: 8080
-            periodSeconds: 2
-            failureThreshold: 3
           lifecycle:` },
        { name: "попыток ровно на заминку", edit: `manifests/api.yaml
-            failureThreshold: 3
+            failureThreshold: 18` },
        { name: "живость ждёт ответа дольше", edit: `manifests/api.yaml
             periodSeconds: 2
             failureThreshold: 3
+            timeoutSeconds: 5` },
        { name: "живость проверяет порт", edit: `manifests/api.yaml
           livenessProbe:
-            httpGet:
-              path: /health/full
-              port: 8080
+            tcpSocket:
+              port: 8080` },
      ],
      right: [
        { name: "живость спрашивает /ready: эта версия базу в нём не трогает", edit: `manifests/api.yaml
-              path: /health/full
+              path: /ready` },
      ],
    },
  ],
  // Соседние задания решены по-разному, и проверяют их подряд на одном кластере, как у ученика.
  together: [
    { name: "первое не решено, второе решено", solved: [2], want: { 1: false, 2: /Сначала задание 1/ } },
    { name: "в первом заявка слишком большая, второе решено", solved: [2], edit: `manifests/price.yaml
             requests:
+              cpu: 400m
               memory: 64Mi`, want: { 1: false, 2: /Сначала задание 1/ } },
    { name: "в первом много копий навсегда, второе решено", solved: [2], edit: `manifests/scaling.yaml
     name: price
-  minReplicas: 2
+  minReplicas: 6`, want: { 1: false, 2: /Сначала задание 1/ } },
    { name: "в первом заявка с запасом, второе решено", solved: [2], edit: `manifests/price.yaml
             requests:
+              cpu: 150m
               memory: 64Mi`, want: { 1: true, 2: true } },
    { name: "в первом заявка вдвое меньше, второе решено", solved: [2], edit: `manifests/price.yaml
             requests:
+              cpu: 50m
               memory: 64Mi`, want: { 1: true, 2: true } },
    { name: "первое решено, второе нет", solved: [1], want: { 1: true, 2: /посреди потока гостей/ } },
    { name: "первое решено, во втором вписали среднее", solved: [1], edit: `manifests/price.yaml
-  replicas: 2
+  replicas: 3`, want: { 1: true, 2: /посреди потока гостей/ } },
    { name: "первое решено, во втором подняли наименьшее число", solved: [1], edit: `manifests/scaling.yaml
     name: price
-  minReplicas: 2
+  minReplicas: 3`, want: { 1: true, 2: /посреди потока гостей/ } },
    { name: "третье не решено, четвёртое решено", solved: [1, 2, 4], want: { 3: false, 4: true } },
  ],
};
