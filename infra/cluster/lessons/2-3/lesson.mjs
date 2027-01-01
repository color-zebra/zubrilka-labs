import { base, copies, crowd, deploy } from "../../cli/cluster.mjs";
import { describe, getJson, kubectl, sleep, until, visit } from "../../cli/world.mjs";

const NEWS = "Детям до семи лет — бесплатно";
const extra = `apiVersion: v1
kind: Pod
metadata: { name: guide, labels: { app: guide } }
spec:
  containers:
    - name: guide
      image: registry.tours.example/sms:1.2.0
      command: ["sleep", "600"]
      resources: { requests: { cpu: 500m, memory: 64Mi } }
`;

export default {
  title: "Выкатка застряла",
  ready: "Сегодняшняя выкатка уже прошла: kubectl get pods. Файлы — в ~/tours, список собранных версий — в versions.txt.",
  yesterday: true,
  tasks: [
    {
      async probe() {
        const seen = [];
        for (let i = 0; i < 10; i += 1) seen.push(await visit("/"));
        const bad = seen.find(({ status }) => status !== 200);
        if (bad) return `Гость открыл главную страницу: ${describe(bad)}.`;
        const old = seen.find(({ text }) => !text.includes(NEWS));
        if (old) return `Страница открывается, но строки «${NEWS}» на ней нет. Внизу написано: версия ${old.version}.`;
        const list = await copies("site");
        if (list.length < 2 || list.some(({ ready }) => !ready)) return "Новая страница открывается, но работают не все копии site.";
        const { code } = await deploy({ wait: "30s" });
        if (code !== 0 && (await copies("site")).some(({ ready }) => !ready)) return "Страница новая, но deploy.sh так и не дождался копий site.";
        return null;
      },
      wrong: [
        { name: "вернули прежнюю версию", edit: `manifests/site.yaml
-          image: registry.tours.example/site:2.4
+          image: registry.tours.example/site:2.3.0` },
        { name: "поставили другую версию из списка", edit: `manifests/site.yaml
-          image: registry.tours.example/site:2.4
+          image: registry.tours.example/site:2.5.0` },
        { name: "попросили не скачивать образ", edit: `manifests/site.yaml
           image: registry.tours.example/site:2.4
+          imagePullPolicy: Never` },
        { name: "последнюю, какая есть", edit: `manifests/site.yaml
-          image: registry.tours.example/site:2.4
+          image: registry.tours.example/site:latest` },
        { name: "номер поменяли прямо в кластере", run: `kubectl set image deployment/site site=registry.tours.example/site:2.4.0; kubectl rollout status deployment site --timeout=30s` },
      ],
    },
    {
      note: "Смотрю, хватает ли места, это до полуминуты…",
      async probe() {
        const lacking = await copies("api");
        if (lacking.length < 2) return `Копий api ${lacking.length}, а нужно две: вечером одной не хватит.`;
        if ((await until(async () => (await copies("api")).every(({ ready }) => ready), 10_000)) === null) return `Из ${lacking.length} копий api работает ${(await copies("api")).filter(({ ready }) => ready).length}. Остальным не нашлось места на узле.`;
        const { items } = await getJson(["pods", "-n", "tours"]);
        const asked = (value = "0") => (value.endsWith("m") ? parseFloat(value) : parseFloat(value) * 1000);
        const nameless = items.filter(({ spec }) => spec.containers.some(({ resources }) => asked(resources?.requests?.cpu) === 0));
        if (nameless.length > 0) return `Копии запущены, но ${nameless[0].metadata.name} не назвала, сколько процессора ей нужно. Кластер считает, что нисколько, и поставит рядом сколько угодно соседей.`;
        const modest = items.find(({ spec }) => spec.containers.some(({ resources }) => asked(resources.requests.cpu) < 20));
        if (modest) return `Копии запущены, но ${modest.metadata.name} просит ${modest.spec.containers[0].resources.requests.cpu} процессора. Под гостями она тратит в десятки раз больше, и кластер об этом не узнает.`;
        for (const [app, count] of [["site", 2], ["price", 2], ["sms", 1], ["cart", 1]]) {
          const running = (await copies(app)).filter(({ image }) => image).length;
          if (running < count) return `Место для api нашлось, но копий ${app} стало ${running}, а было ${count}.`;
        }
        // Завтра на этот же узел приедет ещё одна программа.
        await kubectl(["apply", "-n", "tours", "-f", "-"], { input: extra });
        const settled = await until(async () => (await copies("guide"))[0] && (await getJson(["pod", "guide", "-n", "tours"])).status.phase === "Running", 15_000);
        await kubectl(["delete", "pod", "guide", "-n", "tours", "--grace-period=1"]);
        if (settled === null) return "Копии api работают. Но завтра на этот узел приедет ещё одна программа, с заявкой в полъядра, и ей места не нашлось.";
        return null;
      },
      wrong: [
        { name: "урезали число копий", edit: `manifests/api.yaml
-  replicas: 2
+  replicas: 1` },
        { name: "заявку убрали совсем", edit: `manifests/api.yaml
             requests:
-              cpu: 1000m
               memory: 64Mi` },
        { name: "заявка ноль", edit: `manifests/api.yaml
-              cpu: 1000m
+              cpu: 0` },
        { name: "заявка для вида", edit: `manifests/api.yaml
-              cpu: 1000m
+              cpu: 1m` },
        { name: "отобрали место у соседа", edit: `manifests/api.yaml
-              cpu: 1000m
+              cpu: 800m

manifests/price.yaml
-  replicas: 2
+  replicas: 1` },
        { name: "уменьшили, но мало", edit: `manifests/api.yaml
-              cpu: 1000m
+              cpu: 600m` },
        { name: "добавили предел, заявка прежняя", edit: `manifests/api.yaml
             limits:
+              cpu: 1000m
               memory: 256Mi` },
      ],
      right: [
        { name: "заявка с запасом", edit: `manifests/api.yaml
-              cpu: 1000m
+              cpu: 200m` },
      ],
    },
    {
      note: "Выкатываю site под потоком гостей, это около минуты…",
      async probe() {
        if ((await visit("/")).status !== 200) return "Главная страница не открывается, выкатывать под потоком нечего. Сначала задание 1.";
        let finished = true;
        // Изредка вход узнаёт об уходе копий вовремя, и выкатка случайно проходит гладко. Три раза подряд так не везёт.
        const answers = await crowd("/", 30, async (seen) => {
          await sleep(2000);
          for (let round = 0; round < 3 && finished && seen.every(({ status }) => status === 200); round += 1) {
            await kubectl(["rollout", "restart", "deployment", "site"]);
            finished = (await kubectl(["rollout", "status", "deployment", "site", "--timeout=90s"], { limit: 100 })).code === 0;
            await sleep(6000);
          }
        });
        if (!finished) return "Мы запустили выкатку site, и за полторы минуты она не закончилась.";
        const bad = answers.filter(({ status }) => status !== 200);
        if (bad.length > 0) return `Мы заменили копии site, а гости в это время открывали страницу: ${answers.length} раз. Ошибку увидели ${bad.length} раз, первая — ${describe(bad[0])}.`;
        return null;
      },
      wrong: [
        { name: "добавили копий", edit: `manifests/site.yaml
-  replicas: 2
+  replicas: 5` },
        { name: "только размер порции", edit: `manifests/site.yaml
   replicas: 2
+  strategy:
+    rollingUpdate:
+      maxSurge: 1
+      maxUnavailable: 0` },
        { name: "дали больше времени на уход", edit: `manifests/site.yaml
     spec:
+      terminationGracePeriodSeconds: 60
       containers:` },
        { name: "пауза длиннее срока на уход", edit: `manifests/site.yaml
             failureThreshold: 5
+          lifecycle:
+            preStop:
+              sleep:
+                seconds: 45` },
      ],
      right: [
        { name: "пауза командой sleep", edit: `manifests/site.yaml
             failureThreshold: 5
+          lifecycle:
+            preStop:
+              exec:
+                command: ["sleep", "5"]` },
      ],
    },
    {
      async probe() {
        const booked = await visit("/api/bookings", { method: "POST", body: { walk: "roofs", guest: "Проверка" } });
        const look = async () => {
          const answer = await visit("/price?walk=roofs");
          if (answer.status !== 200) return `Гость открыл цену: ${describe(answer)}.`;
          const { price } = JSON.parse(answer.text);
          if (price !== 8000) return `«Крыши и дворы» стоят 8000 ₸, а гость видит ${price} ₸.`;
          return answer.version === "3.1.0" ? null : `Цена верная, но работает версия price ${answer.version}, а вчера работала другая.`;
        };
        const now = await look();
        if (now) return now;
        await deploy({ wait: "30s" });
        await sleep(3000);
        const later = await look();
        if (later) return `Сейчас всё верно. Но CI запустил deploy.sh ещё раз, и вот что вышло: ${later}`;
        if (booked.status === 201 && !(await base("state")).bookings.length) return "Цена верная, но после выкатки пропали брони.";
        return null;
      },
      wrong: [
        { name: "откатили командой, файл прежний", run: `kubectl set image deployment/price price=registry.tours.example/price:3.1.0; kubectl rollout status deployment price --timeout=30s` },
        { name: "спрятали ошибку скидкой", edit: `manifests/settings.yaml
-  DISCOUNT: "0"
+  DISCOUNT: "-9900"` },
        { name: "вписали номер, которого нет", edit: `manifests/price.yaml
-          image: registry.tours.example/price:3.2.0
+          image: registry.tours.example/price:3.2` },
      ],
    },
  ],
};
