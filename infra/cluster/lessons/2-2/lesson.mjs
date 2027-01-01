import { base, copies } from "../../cli/cluster.mjs";
import { describe, getJson, kubectl, sleep, until, visit } from "../../cli/world.mjs";

const book = () => visit("/api/bookings", { method: "POST", body: { walk: "roofs", guest: "Проверка" } });
const test = () => visit("/sms", { method: "POST", body: { phone: "+7 700 000 00 01" } });
/** «ошибка 404 — ответила программа site»: кто ответил, видно по заголовку x-program. */
const said = (answer) => `${describe(answer)}${answer.program ? `, ответила программа ${answer.program}` : answer.status ? ", ответил сам вход" : ""}`;

export default {
  title: "Всё работает, а не открывается",
  ready: "Откройте сайт в браузере или так: curl -i http://tours.example. Файлы — в ~/tours.",
  tasks: [
    {
      async probe() {
        const answers = [];
        for (let i = 0; i < 20; i += 1) answers.push(await book());
        const bad = answers.filter(({ status, program }) => status !== 201 || program !== "api");
        if (bad.length > 0) return `Гости отправили двадцать броней, не принято ${bad.length}: ${said(bad[0])}.`;
        const { bookings } = await base("state");
        if (bookings.length < 20) return `Все двадцать броней приняты, а в базе их ${bookings.length}.`;
        const page = await visit("/");
        if (page.status !== 200) return `Брони принимаются, а главная страница не открылась: ${said(page)}.`;
        return null;
      },
      wrong: [
        { name: "Service ищет общую метку всех программ", edit: `manifests/api.yaml
-    app: tours-api
+    part-of: tours` },
        { name: "отбор убрали совсем", edit: `manifests/api.yaml
-  selector:
-    app: tours-api
   ports:` },
        { name: "новую метку дали только самим копиям", edit: `manifests/api.yaml
       labels:
-        app: api
+        app: tours-api` },
        { name: "добавили копий", edit: `manifests/api.yaml
-  replicas: 2
+  replicas: 4` },
        { name: "отбор поправили прямо в кластере", run: `kubectl patch service api -p '{"spec":{"selector":{"app":"api"}}}'` },
      ],
      right: [
        { name: "отбор по двум меткам", edit: `manifests/api.yaml
-    app: tours-api
+    app: api
+    part-of: tours` },
        { name: "копии переименовали вслед за Service", edit: `manifests/api.yaml
     matchLabels:
-      app: api
+      app: tours-api

       labels:
-        app: api
+        app: tours-api` },
      ],
    },
    {
      async probe() {
        const ask = async () => {
          const answers = [];
          for (let i = 0; i < 10; i += 1) answers.push(await visit("/price?walk=roofs"));
          return answers.find(({ status, program }) => status !== 200 || program !== "price");
        };
        const bad = await ask();
        if (bad) return `Гость открыл цену прогулки: ${said(bad)}.`;
        const page = await visit("/");
        if (page.status !== 200 || page.text.includes("уточняется")) return "По адресу /price цена есть, а на главной странице её нет: программа site берёт цену у price по имени.";
        // Копии живут недолго и адреса у них меняются. Имя должно пережить любую из них.
        await kubectl(["delete", "pods", "-l", "app=price", "--grace-period=1"]);
        if ((await until(async () => { const list = await copies("price"); return list.length >= 2 && list.every(({ ready }) => ready); }, 30_000)) === null) return "Мы удалили все копии price, и новые за полминуты не поднялись.";
        // Вход узнаёт о новых копиях не сразу. Не узнает и за десять секунд — значит, дело в файле.
        await until(async () => (await visit("/price?walk=roofs")).status === 200, 10_000);
        const again = await ask();
        if (again) return `Мы удалили все копии price, поднялись новые, и цена пропала: ${said(again)}.`;
        return null;
      },
      wrong: [
        { name: "поправили порт в описании контейнера", edit: `manifests/price.yaml
-            - containerPort: 8080
+            - containerPort: 3000` },
        { name: "поменяли внешний порт Service", edit: `manifests/price.yaml
-    - port: 80
+    - port: 8080` },
        { name: "внешний порт поменяли и у входа, а site забыли", edit: `manifests/price.yaml
-    - port: 80
-      targetPort: 3000
+    - port: 8080

manifests/ingress.yaml
                 name: price
                 port:
-                  number: 80
+                  number: 8080` },
        { name: "вход ведёт на другую программу", edit: `manifests/ingress.yaml
-                name: price
+                name: site` },
      ],
      right: [
        { name: "порт по имени", edit: `manifests/price.yaml
-            - containerPort: 8080
+            - name: web
+              containerPort: 8080

-      targetPort: 3000
+      targetPort: web` },
      ],
    },
    {
      note: "Отправляю пробные сообщения, это до минуты…",
      async probe() {
        const ready = async () => (await copies("sms")).some((copy) => copy.ready);
        if ((await until(ready, 15_000)) === null) {
          const answer = await test();
          return `Дарина нажала «отправить пробное»: ${said(answer)}. Копия sms запущена, но не готова.`;
        }
        await until(async () => (await test()).status === 201, 10_000);
        const first = await test();
        if (first.status !== 201) return `Дарина нажала «отправить пробное»: ${said(first)}.`;
        if (!(await base("state")).letters.some((letter) => letter.test)) return "Программа ответила, что сообщение ушло, а до службы сообщений оно не дошло.";

        // Вторая копия просыпается дольше обычного: угадать срок нельзя, можно только спросить. Пока спит, запросов ей давать нельзя.
        const { spec: { template } } = await getJson(["deployment", "sms", "-n", "tours"]);
        const [container] = template.spec.containers;
        delete container.livenessProbe;
        container.env = [...(container.env ?? []), { name: "BOOT_MS", value: "14000" }];
        const second = { apiVersion: "v1", kind: "Pod", metadata: { name: "sms-second", labels: template.metadata.labels }, spec: template.spec };
        await kubectl(["apply", "-n", "tours", "-f", "-"], { input: JSON.stringify(second) });
        const answers = [];
        for (const end = Date.now() + 19_000; Date.now() < end; await sleep(100)) answers.push(await test());
        const bad = answers.filter(({ status }) => status !== 201);
        await kubectl(["delete", "pod", "sms-second", "-n", "tours", "--grace-period=1"]);
        if (bad.length > 0) return `Первое сообщение ушло. Потом мы запустили вторую копию sms, и пока она просыпалась, ${bad.length} сообщений из ${answers.length} потерялись: ${said(bad[0])}. Копии, которая ещё не проснулась, уже давали работу.`;
        return null;
      },
      wrong: [
        { name: "проверку готовности убрали", edit: `manifests/sms.yaml
-          readinessProbe:
-            httpGet:
-              host: status.studio.example
-              path: /sms
-              port: 80
-            periodSeconds: 2` },
        { name: "готовность всегда говорит «да»", edit: `manifests/sms.yaml
           readinessProbe:
-            httpGet:
-              host: status.studio.example
-              path: /sms
-              port: 80
+            exec:
+              command: ["true"]` },
        { name: "готовность спрашивает нашу базу, а не саму программу", edit: `manifests/sms.yaml
-              host: status.studio.example
-              path: /sms
-              port: 80
+              path: /sms
+              port: 80` },
        { name: "готовность спрашивает лабораторный порт", edit: `manifests/sms.yaml
           readinessProbe:
-            httpGet:
-              host: status.studio.example
-              path: /sms
-              port: 80
+            tcpSocket:
+              port: 9090` },
      ],
      right: [
        { name: "подождать двадцать секунд и считать готовой", edit: `manifests/sms.yaml
           readinessProbe:
-            httpGet:
-              host: status.studio.example
-              path: /sms
-              port: 80
+            initialDelaySeconds: 20
+            exec:
+              command: ["true"]` },
        { name: "спрашивает, открыт ли порт", edit: `manifests/sms.yaml
           readinessProbe:
-            httpGet:
-              host: status.studio.example
-              path: /sms
-              port: 80
+            tcpSocket:
+              port: 8080` },
        { name: "спрашивает /alive", edit: `manifests/sms.yaml
-              host: status.studio.example
-              path: /sms
-              port: 80
+              path: /alive
+              port: 8080` },
      ],
    },
    {
      async probe() {
        const added = await visit("/cart", { method: "POST", body: { items: ["roofs", "harbour"] } });
        if (added.status !== 201) return `Гость положил прогулку в корзину: ${said(added)}.`;
        const { id } = JSON.parse(added.text);
        const walk = [
          ["главную страницу", "/", "site"],
          ["список прогулок", "/api/walks", "api"],
          ["цену", "/price?walk=roofs", "price"],
          ["корзину", `/cart?id=${id}`, "cart"],
          ["оформление", `/checkout?id=${id}`, "site"],
        ];
        for (const [what, path, program] of walk) {
          const answer = await visit(path);
          if (answer.status !== 200 || answer.program !== program) return `Прогулка в корзине. Дальше гость открыл ${what}, и вот что вышло: ${answer.status === 200 ? `ответила программа ${answer.program}` : said(answer)}.`;
        }
        return null;
      },
      wrong: [
        { name: "переименовали Service, и его потерял site", edit: `cart/templates/cart.yaml
 kind: Service
-metadata: { name: {{ .Release.Name }} }
+metadata: { name: shopping-cart }` },
        { name: "адрес корзины отдали сайту", edit: `manifests/ingress.yaml
-                name: shopping-cart
+                name: site` },
        { name: "строку входа убрали", edit: `manifests/ingress.yaml
-          - path: /cart
-            pathType: Prefix
-            backend:
-              service:
-                name: shopping-cart
-                port:
-                  number: 80` },
        { name: "поправили имя, но не порт", edit: `manifests/ingress.yaml
-                name: shopping-cart
-                port:
-                  number: 80
+                name: cart
+                port:
+                  number: 8080` },
      ],
      right: [
        { name: "второе имя для той же корзины", edit: `manifests/ingress.yaml
+apiVersion: v1
+kind: Service
+metadata:
+  name: shopping-cart
+spec:
+  selector:
+    app: cart
+  ports:
+    - port: 80
+      targetPort: 8080
+---
 apiVersion: networking.k8s.io/v1` },
      ],
    },
  ],
};
