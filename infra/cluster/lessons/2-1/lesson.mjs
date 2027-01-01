import { copies, restartsOf, tell } from "../../cli/cluster.mjs";
import { describe, kubectl, sleep, until, visit } from "../../cli/world.mjs";

/** Гость обновляет страницу: сколько раз из скольких она не открылась и что он увидел. */
async function watch(seconds) {
  const bad = [];
  let total = 0;
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(400)) {
    const answer = await visit("/");
    total += 1;
    if (answer.status !== 200) bad.push(answer);
  }
  return { bad, total };
}

const LEAK_MB = 700;

export default {
  title: "Перезапускается и молчит",
  ready: "Посмотрите, что в кластере: kubectl get pods. Файлы — в ~/tours.",
  tasks: [
    {
      note: "Смотрю на страницу как гость, это около минуты…",
      async probe() {
        if ((await copies("site")).length === 0) return "В кластере нет ни одной копии site.";
        const before = await restartsOf("site");
        const { bad, total } = await watch(20);
        const added = (await restartsOf("site")) - before;
        if (bad.length > 0) return `Гость обновил страницу ${total} раз, и ${bad.length} раз она не открылась: ${describe(bad[0])}.`;
        if (added > 0) return `Страница открывается, но за двадцать секунд копии site перезапустились ещё раз. Всего перезапусков: ${before + added}.`;

        // Зависшую копию должны перезапустить: ради этого проверка живости и нужна.
        const [victim] = (await copies("site")).filter(({ ready }) => ready);
        if (!victim) return "Ни одна копия site не готова принимать гостей.";
        await tell(victim.name, "hang");
        const restarted = async () => (await copies("site")).every(({ name, restarts }) => name !== victim.name || restarts > victim.restarts);
        if ((await until(restarted, 45_000)) === null) return `Страница открывается. Но мы подвесили одну копию, ${victim.name}, и за 45 секунд её никто не перезапустил. Так она и останется висеть.`;

        // Чужая беда — не повод перезапускаться: api лёг, а site жив.
        await until(async () => (await copies("site")).every(({ ready }) => ready), 20_000);
        const calm = await restartsOf("site");
        await kubectl(["scale", "deployment", "api", "--replicas=0"]);
        await sleep(15_000);
        const hurt = (await restartsOf("site")) - calm;
        await kubectl(["scale", "deployment", "api", "--replicas=2"]);
        await until(async () => (await visit("/")).status === 200, 20_000);
        if (hurt > 0) return "Страница открывается, зависшую копию перезапускают. Но мы остановили api на пятнадцать секунд, и копии site стали перезапускаться вместе с ним. Перезапуск site чужую поломку не лечит.";
        return null;
      },
      wrong: [
        { name: "проверку живости убрали", edit: `manifests/site.yaml
-          livenessProbe:
-            httpGet:
-              path: /health
-              port: 8080
-            periodSeconds: 2
-            failureThreshold: 5` },
        { name: "дали тысячу попыток", edit: `manifests/site.yaml
               path: /health
               port: 8080
             periodSeconds: 2
-            failureThreshold: 5
+            failureThreshold: 1000` },
        { name: "добавили копий", edit: `manifests/site.yaml
-  replicas: 2
+  replicas: 5` },
        { name: "проверка смотрит, открыт ли порт", edit: `manifests/site.yaml
           livenessProbe:
-            httpGet:
-              path: /health
-              port: 8080
+            tcpSocket:
+              port: 8080` },
        { name: "проверка всегда говорит «да»", edit: `manifests/site.yaml
           livenessProbe:
-            httpGet:
-              path: /health
-              port: 8080
+            exec:
+              command: ["true"]` },
        { name: "живость спрашивает главную страницу", edit: `manifests/site.yaml
-              path: /health
+              path: /` },
        { name: "проверку убрали прямо в кластере, файл прежний", run: `kubectl patch deployment site --type=json -p '[{"op":"remove","path":"/spec/template/spec/containers/0/livenessProbe"}]'; kubectl rollout status deployment site --timeout=30s` },
      ],
      right: [
        { name: "спрашивает /ready", edit: `manifests/site.yaml
-              path: /health
+              path: /ready` },
        { name: "верный адрес и больше терпения", edit: `manifests/site.yaml
-              path: /health
+              path: /alive
               port: 8080
-            periodSeconds: 2
-            failureThreshold: 5
+            periodSeconds: 5
+            failureThreshold: 3` },
      ],
    },
    {
      async probe() {
        // Задание 1 могли ещё не решить. Тогда копии site перезапускаются, и страница открывается не с первого раза.
        let page;
        await until(async () => (page = await visit("/")).status === 200, 20_000);
        const { status, text } = page;
        if (status !== 200) return `Страница не открылась: ${describe({ status })}. Цену не посмотреть, сначала задание 1.`;
        if (text.includes("цена уточняется")) return "На странице вместо цен написано «цена уточняется»: программа price не отвечает.";
        const shown = /Старый город[^<]*— ([^<]+)</.exec(text)?.[1] ?? "ничего";
        if (!/^6000 (₸|KZT|тенге|тг)$/.test(shown)) return `Прогулка «Старый город» стоит 6000 ₸, а на странице — «${shown}».`;
        const before = await restartsOf("price");
        await sleep(8000);
        const list = await copies("price");
        if (list.length < 2 || list.some(({ ready }) => !ready) || (await restartsOf("price")) > before) return "Цена на странице верная, но не все копии price работают: загляните в kubectl get pods.";
        return null;
      },
      wrong: [
        { name: "команду запуска заменили на сон", edit: `manifests/price.yaml
           image: registry.tours.example/price:3.1.0
+          command: ["sleep", "100000"]` },
        { name: "вписали рубли", edit: `manifests/settings.yaml
-  CURRENCY_CODE: "KZT"
+  CURRENCY: "₽"` },
        { name: "настройка есть, но пустая", edit: `manifests/settings.yaml
-  CURRENCY_CODE: "KZT"
+  CURRENCY: ""` },
        { name: "настройку вписали прямо в кластере", run: `kubectl set env deployment/price CURRENCY=₸; kubectl rollout status deployment price --timeout=30s` },
      ],
      right: [
        { name: "настройка в описании самой программы", edit: `manifests/price.yaml
           envFrom:
             - configMapRef:
                 name: tours-settings
+          env:
+            - name: CURRENCY
+              value: "₸"` },
        { name: "прежнюю настройку оставили, новую добавили", edit: `manifests/settings.yaml
   CURRENCY_CODE: "KZT"
+  CURRENCY: "KZT"` },
      ],
    },
    {
      note: "Собираю отчёт, это до полуминуты…",
      async probe() {
        const before = await copies("api");
        if (!before.some(({ ready }) => ready)) return "Ни одна копия api не готова принимать запросы.";
        const report = visit("/api/report", { wait: 15_000 });
        const bookings = await Promise.all([300, 600, 900].map(async (ms) => { await sleep(ms); return visit("/api/bookings", { method: "POST", body: { walk: "roofs", guest: "Проверка" } }); }));
        const { status } = await report;
        if (status !== 200) return `Отчёт не собрался: ${status === 0 ? "соединение оборвалось" : describe({ status })}.`;
        if (bookings.some((answer) => answer.status !== 201)) return "Отчёт собрался, но пока его собирали, бронь не принялась.";

        // Утечка: программа начинает набирать память и сама не остановится. Остановить её должен предел.
        const [victim, ...others] = (await copies("api")).filter(({ ready }) => ready);
        await tell(victim.name, `leak?mb=${LEAK_MB}`);
        const stopped = async () => (await copies("api")).some(({ name, restarts, last }) => name === victim.name && restarts > victim.restarts && last?.reason === "OOMKilled");
        if ((await until(stopped, 15_000)) === null) {
          await kubectl(["delete", "pod", victim.name, "--grace-period=1"]);
          return `Отчёт собирается. Но мы включили в одной копии утечку: она набрала ${LEAK_MB} МБ, и её никто не остановил. На узле 2 ГБ на всех, соседям скоро не хватит.`;
        }
        const now = await copies("api");
        if (others.some(({ name, restarts }) => (now.find((copy) => copy.name === name)?.restarts ?? Infinity) > restarts)) return "Утечку в одной копии остановили, но вместе с ней упала и соседняя.";
        await until(async () => (await copies("api")).every(({ ready }) => ready), 20_000);
        return null;
      },
      wrong: [
        { name: "предел убрали", edit: `manifests/api.yaml
-            limits:
-              memory: 128Mi` },
        { name: "предел на весь узел", edit: `manifests/api.yaml
-              memory: 128Mi
+              memory: 2Gi` },
        { name: "подняли, но на отчёт не хватило", edit: `manifests/api.yaml
-              memory: 128Mi
+              memory: 144Mi` },
        { name: "добавили копий", edit: `manifests/api.yaml
-  replicas: 2
+  replicas: 4` },
        { name: "подняли заявку вместо предела", edit: `manifests/api.yaml
-              memory: 64Mi
+              memory: 128Mi` },
      ],
      right: [
        { name: "предел 512", edit: `manifests/api.yaml
-              memory: 128Mi
+              memory: 512Mi` },
      ],
    },
  ],
};
