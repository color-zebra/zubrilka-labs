import { base, copies, crowd, deploy, restartsOf, tell } from "../../cli/cluster.mjs";
import { FLOWS } from "../../cli/guests.mjs";
import { describe, getJson, kubectl, sleep, until, visit } from "../../cli/world.mjs";

const wanted = async (app) => (await getJson(["deployment", app, "-n", "tours"])).spec.replicas;
const readyOf = async (app) => (await copies(app)).filter(({ ready }) => ready).length;
const failed = (answers) => answers.filter(({ status }) => status !== 200);
const share = (answers) => Math.round((failed(answers).length / Math.max(1, answers.length)) * 100);
/** Соединений у базы 60, десять из них нужны бухгалтерии. */
const FOR_API = 50;

export default {
  title: "Гостей много, копий мало",
  ready: "Пустить гостей: lab guests price, в соседнем окне — kubectl get hpa. Файлы — в ~/tours.",
  tasks: [
    {
      note: "Пускаю вечерний поток к price, это до двух минут…",
      async probe() {
        if ((await visit(FLOWS.price)).status !== 200) return "Цена не открывается, пускать гостей рано.";
        const quiet = await wanted("price");
        if (quiet > 3) return `Гостей ещё нет, а копий price уже ${quiet}. Держать их весь день незачем: за каждую платят.`;
        let grown = null;
        let last = [];
        const answers = await crowd(FLOWS.price, 100, async (all) => {
          grown = await until(async () => (await readyOf("price")) >= 4, 75_000, 1000);
          if (grown === null) return;
          // Четыре копии справляются впритык, остальные ещё подходят. Ждём не срок, а шесть секунд подряд без ошибок.
          for (const end = Date.now() + 75_000; Date.now() < end;) {
            const from = all.length;
            await sleep(6000);
            last = all.slice(from);
            if (share(last) <= 2) return;
          }
        });
        if (grown === null) {
          const [hpa] = (await getJson(["hpa", "-n", "tours"])).items.filter(({ spec }) => spec.scaleTargetRef.name === "price");
          return `Гости шли больше минуты, а копий price ${await readyOf("price")}, хотя нужно хотя бы четыре. Ошибку увидели ${share(answers)} % гостей.${hpa ? "" : " Автомасштабирования для price в кластере нет."}`;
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
      note: "Запускаю deploy.sh днём и посреди вечера, это до четырёх минут…",
      async probe() {
        // День: гостей нет, копий мало. Выкатка не должна поднять лишние. Если гости только что ушли с прошлого задания, кластер ещё минуту
        // помнит о них и вернёт копии, убранные руками. Поэтому ждём, пока он уберёт их сам.
        await until(async () => (await wanted("price")) <= 3, 150_000, 2000);
        await kubectl(["scale", "deployment", "price", "--replicas=2"]);
        await deploy({ wait: "30s" });
        const day = await wanted("price");
        if (day > 3) return `Гостей нет, а выкатка подняла копии price до ${day}.`;
        let evening = 0;
        let least = Infinity;
        const answers = await crowd(FLOWS.price, 100, async () => {
          // Пять, а не четыре: иначе тройка, вписанная в файл, похожа на обычную убыль на одну копию.
          if ((await until(async () => (await readyOf("price")) >= 5, 100_000, 1000)) === null) return;
          await sleep(3000);
          evening = await wanted("price");
          const rolling = deploy({ wait: "30s" });
          for (const end = Date.now() + 12_000; Date.now() < end; await sleep(300)) least = Math.min(least, await wanted("price"));
          await rolling;
        });
        if (evening === 0) return `Гости шли больше минуты, а копий price не прибавилось. Ошибку увидели ${share(answers)} %. Сначала задание 1.`;
        if (least < evening - 1) return `Вечер, копий price ${evening}. Запустили deploy.sh, и их стало ${least}, посреди потока гостей.`;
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
        if ((await visit(FLOWS.api)).status !== 200) return "Свободные места не открываются, пускать гостей рано.";
        await base("forget");
        let last = [];
        let during = [];
        await crowd(FLOWS.api, 110, async (all) => {
          await sleep(45_000);
          await until(async () => (await readyOf("api")) >= 5, 30_000, 1000);
          await sleep(3000);
          const before = all.length;
          await kubectl(["rollout", "restart", "deployment", "api"]);
          await kubectl(["rollout", "status", "deployment", "api", "--timeout=60s"], { limit: 70 });
          await sleep(3000);
          during = all.slice(before);
          await sleep(2000);
          const from = all.length;
          await sleep(6000);
          last = all.slice(from);
        });
        const { refused, peak } = await base("state");
        const count = await readyOf("api");
        if (refused > 0) return `Рабочих копий api — ${count}, а на время замены их ещё больше. Соединений не хватило, и база отказала ${refused} раз: «соединений больше нет».`;
        if (peak > FOR_API) return `База никому не отказала, но во время замены копий программы заняли ${peak} соединений из 60. Бухгалтерии нужно десять, и столько уже не осталось.`;
        if (share(during) > 10 && count >= 5) return `Соединений хватило. Но пока копии api заменяли, ошибку увидели ${share(during)} % гостей: работать было почти некому.`;
        if (share(last) > 3) return `Соединений хватило. Но копий api ${count}, и они не справляются: ошибку видят ${share(last)} % гостей.`;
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
          await base("sleep?ms=30000");
          await sleep(34_000);
          healed = await until(async () => (await visit(FLOWS.api)).status === 200, 15_000);
        });
        const now = await copies("api");
        const added = now.filter(({ name }) => names.includes(name)).reduce((sum, { restarts }) => sum + restarts, 0) - before;
        if (added > 0) return `База задумалась на полминуты, и за это время копии api перезапустились: ${added}. Базу это не разбудило, а гости ждали дольше.`;
        if (healed === null) return "База уже проснулась, а api так и не пришёл в себя.";
        const [victim] = now.filter(({ ready }) => ready);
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
};
