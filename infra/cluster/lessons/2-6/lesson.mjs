import { base, copies, restartsOf, tell } from "../../cli/cluster.mjs";
import { nightWithGuests } from "../../cli/night.mjs";
import { describe, kubectl, sleep, step, until, visit } from "../../cli/world.mjs";

const NEWS = "прогулка на крышу театра";
/** Дозвонится ли программа sms по этому адресу: пробуем изнутри её копии. */
async function reaches(host, port) {
  const script = `const s=require("net").connect(${port},"${host}");s.on("connect",()=>process.exit(0));s.on("error",()=>process.exit(1));setTimeout(()=>process.exit(1),3000)`;
  return (await kubectl(["exec", "-n", "tours", "deploy/sms", "--", "node", "-e", script], { limit: 15 })).code === 0;
}
const addressOf = async (name, namespace) => (await kubectl(["get", "service", name, "-n", namespace, "-o", "jsonpath={.spec.clusterIP}"])).out;

export default {
  title: "Смена",
  ready: "Три жалобы ждут. Файлы — в ~/tours.",
  yesterday: true,
  tasks: [
    {
      note: "Бронирую прогулку и жду напоминание, это до полуминуты…",
      async probe() {
        const booked = await visit("/api/bookings", { method: "POST", body: { walk: "harbour", guest: "Гость смены" } });
        if (booked.status !== 201) return `Гость не смог забронировать: ${describe(booked)}.`;
        const came = async () => (await base("state")).letters.some(({ guest }) => guest === "Гость смены");
        if ((await until(came, 20_000, 1000)) === null) return "Гость забронировал прогулку. Прошло двадцать секунд, а напоминание так и не пришло.";
        // Просьба безопасников остаётся в силе: лишнего программе не разрешили.
        if (await reaches(await addressOf("base", "outside"), 5432)) return "Напоминание пришло. Но программа sms теперь может подключиться к базе броней, а безопасники просили это закрыть.";
        if (await reaches(await addressOf("price", "tours"), 80)) return "Напоминание пришло. Но программа sms теперь может ходить и к price, а ей туда не нужно.";
        return null;
      },
      wrong: [
        { name: "правило удалили", edit: `manifests/network.yaml
-  podSelector:
-    matchLabels:
-      app: sms
+  podSelector:
+    matchLabels:
+      app: nobody` },
        { name: "разрешили всё", edit: `manifests/network.yaml
   egress:
+    - {}` },
        { name: "открыли только службу имён", edit: `manifests/network.yaml
   egress:
+    - to:
+        - namespaceSelector:
+            matchLabels:
+              kubernetes.io/metadata.name: kube-system
+      ports:
+        - { port: 53, protocol: UDP }
+        - { port: 53, protocol: TCP }` },
        { name: "открыли всё, что стоит не у нас", edit: `manifests/network.yaml
   egress:
+    - ports:
+        - { port: 53, protocol: UDP }
+    - to:
+        - namespaceSelector:
+            matchLabels:
+              kubernetes.io/metadata.name: outside` },
        { name: "указали порт службы, а не копии", edit: `manifests/network.yaml
   egress:
+    - ports:
+        - { port: 53, protocol: UDP }
+    - to:
+        - namespaceSelector:
+            matchLabels:
+              kubernetes.io/metadata.name: outside
+      ports:
+        - port: 80` },
      ],
      right: [
        { name: "порт 53 куда угодно", edit: `manifests/network.yaml
   egress:
+    - ports:
+        - { port: 53, protocol: UDP }
+    - to:
+        - namespaceSelector:
+            matchLabels:
+              kubernetes.io/metadata.name: outside
+      ports:
+        - port: 8080` },
      ],
    },
    {
      note: "Жду новую версию, потом подвешиваю одну копию. Это до полутора минут…",
      async probe() {
        const fresh = async () => {
          const list = await copies("site");
          return list.length >= 2 && list.every(({ ready }) => ready);
        };
        step("Жду, пока все копии site проснутся…");
        if ((await until(fresh, 70_000, 1000)) === null) return `Прошла минута с лишним, а копии site не готовы. Перезапусков уже ${await restartsOf("site")}.`;
        const page = await visit("/");
        if (page.status !== 200) return `Гость открыл главную страницу: ${describe(page)}.`;
        if (!page.text.includes(NEWS)) return `Страница открывается, но новинки на ней нет. Внизу написано: версия ${page.version}.`;
        const before = await restartsOf("site");
        step("Новинка на месте. Смотрю, не перезапускаются ли копии…");
        await sleep(12_000);
        if ((await restartsOf("site")) > before) return "Новая версия открылась, но копии продолжают перезапускаться.";
        const [victim] = await copies("site");
        step("Подвешиваю одну копию и жду, пока её перезапустят…");
        await tell(victim.name, "hang");
        const restarted = async () => (await copies("site")).every(({ name, restarts }) => name !== victim.name || restarts > victim.restarts);
        const took = await until(restarted, 20_000);
        if (took === null) return "Новая версия у всех. Но мы подвесили одну копию, и за двадцать секунд её никто не перезапустил. Раньше хватало десяти.";
        step("Перезапустили. Жду, пока она снова проснётся…");
        await until(fresh, 45_000, 1000);
        return null;
      },
      wrong: [
        { name: "вернули прежнюю версию", edit: `manifests/site.yaml
-          image: registry.tours.example/site:2.5.0
+          image: registry.tours.example/site:2.4.0` },
        { name: "дали живости минуту терпения", edit: `manifests/site.yaml
-            failureThreshold: 5
+            failureThreshold: 30` },
        { name: "дали живости терпения впритык", edit: `manifests/site.yaml
-            failureThreshold: 5
+            failureThreshold: 12` },
        { name: "проверку живости убрали", edit: `manifests/site.yaml
-          livenessProbe:
-            httpGet:
-              path: /alive
-              port: 8080
-            periodSeconds: 2
-            failureThreshold: 5
           lifecycle:` },
        { name: "времени на запуск дали мало", edit: `manifests/site.yaml
           livenessProbe:
             httpGet:
               path: /alive
               port: 8080
+            initialDelaySeconds: 5` },
      ],
      right: [
        { name: "первую проверку отложили", edit: `manifests/site.yaml
           livenessProbe:
             httpGet:
               path: /alive
               port: 8080
+            initialDelaySeconds: 30` },
      ],
    },
    {
      note: "Ночь: облако освобождает узел, а гости заходят. Это до трёх минут…",
      async probe() {
        const whole = async () => (await Promise.all(["site", "api", "price"].map((app) => copies(app)))).every((list) => list.length > 0 && list.every(({ ready }) => ready));
        step("Жду, пока все копии будут готовы к ночи…");
        if ((await until(whole, 70_000, 1000)) === null || (await visit("/")).status !== 200) return "Сайт не открывается ещё до ночи, проверять рано.";
        const { answers, bad, last, ...result } = await nightWithGuests();
        if (bad.length > 0) {
          const times = bad.map(({ at }) => at);
          return `Пока облако освобождало узел, гости открывали страницу ${answers.length} раз и ${bad.length} раз увидели ошибку или страницу без цен. Сайт не работал ${Math.round((Math.max(...times) - Math.min(...times)) / 1000)} с. Последний увидел вот что: ${last}.`;
        }
        if (!result.done) return `Гости ничего не заметили. Но ночь не кончилась: за ${result.seconds} секунд облако так и не смогло выселить ${result.left.join(", ")}.`;
        return null;
      },
      wrong: [
        { name: "выселять нельзя никого", edit: `manifests/budget.yaml
+apiVersion: policy/v1
+kind: PodDisruptionBudget
+metadata:
+  name: site
+spec:
+  minAvailable: 2
+  selector:
+    matchLabels:
+      app: site
+---
+apiVersion: policy/v1
+kind: PodDisruptionBudget
+metadata:
+  name: api
+spec:
+  minAvailable: 2
+  selector:
+    matchLabels:
+      app: api
+---
+apiVersion: policy/v1
+kind: PodDisruptionBudget
+metadata:
+  name: price
+spec:
+  minAvailable: 2
+  selector:
+    matchLabels:
+      app: price` },
        { name: "добавили копий без бюджета", edit: `manifests/site.yaml
-  replicas: 2
+  replicas: 4

manifests/api.yaml
-  replicas: 2
+  replicas: 4` },
        { name: "бюджет только у site", edit: `manifests/budget.yaml
+apiVersion: policy/v1
+kind: PodDisruptionBudget
+metadata:
+  name: site
+spec:
+  maxUnavailable: 1
+  selector:
+    matchLabels:
+      app: site` },
        { name: "бюджет ищет метку, которой нет", edit: `manifests/budget.yaml
+apiVersion: policy/v1
+kind: PodDisruptionBudget
+metadata:
+  name: tours
+spec:
+  maxUnavailable: 1
+  selector:
+    matchLabels:
+      app: tours` },
      ],
      right: [
        { name: "один бюджет на всех", edit: `manifests/budget.yaml
+apiVersion: policy/v1
+kind: PodDisruptionBudget
+metadata:
+  name: tours
+spec:
+  maxUnavailable: 1
+  selector:
+    matchLabels:
+      part-of: tours` },
      ],
    },
  ],
};
