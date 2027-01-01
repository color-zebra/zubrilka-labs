import { readFileSync, writeFileSync } from "node:fs";
import { base, copies, deploy, tell } from "../../cli/cluster.mjs";
import { describe, kubectl, sleep, TOURS, until, visit } from "../../cli/world.mjs";

const SETTINGS = `${TOURS}/manifests/settings.yaml`;
const NEW = "novyj-priboy";
const DAY = `is=morskoy-briz&is=${NEW}`;
const BROKEN = `&is=${NEW}%0A`;

/** Какую скидку видят гости: по одному ответу от каждой копии price. */
async function discounts() {
  const seen = new Map();
  const { length } = await copies("price");
  for (let i = 0; i < 30 && seen.size < length; i += 1) {
    const answer = await visit("/price?walk=roofs");
    if (answer.status !== 200) return { problem: `Гость открыл цену: ${describe(answer)}.` };
    seen.set(answer.copy, JSON.parse(answer.text).discount);
  }
  return { seen: [...seen.values()] };
}

export default {
  title: "Поменяли, а не поменялось",
  ready: "Сегодняшняя выкатка уже прошла, и все программы работают. Файлы — в ~/tours.",
  yesterday: true,
  // База до вечера пускает и по старому паролю, и по новому. Перед проверкой — ещё и по испорченному: иначе api не поднимется,
  // и первое задание будет ждать, пока решат второе. Строгой база станет во втором.
  outside: (checking) => base(`passwords?${DAY}${checking ? BROKEN : ""}`),
  tasks: [
    {
      note: "Смотрю на скидку, потом меняю её в файле и запускаю deploy.sh. Это до полутора минут…",
      async probe() {
        const before = readFileSync(SETTINGS, "utf8");
        const line = /^( *DISCOUNT: *)["']?(\d+)["']?/m;
        const [, , written] = line.exec(before) ?? [];
        if (!written) return "В файле manifests/settings.yaml нет строки DISCOUNT. Менеджер меняет скидку там и нигде больше.";
        const now = await discounts();
        if (now.problem) return now.problem;
        if (now.seen.some((value) => value !== 10)) return `В файле скидка ${written} %, а гости видят: ${now.seen.join(" и ")} %. Должно быть 10.`;
        // Завтра менеджер впишет другую, и её тоже должны увидеть все.
        try {
          writeFileSync(SETTINGS, before.replace(line, '$1"25"'));
          await deploy({ wait: "60s", busy: true });
          let last;
          const done = await until(async () => {
            last = await discounts();
            return !last.problem && last.seen.every((value) => value === 25);
          }, 45_000, 2000);
          if (done === null) return last.problem ?? `Скидка 10 % видна. Потом мы вписали в settings.yaml 25 % и запустили ваш deploy.sh, а гости видят: ${last.seen.join(" и ")} %.`;
        } finally {
          writeFileSync(SETTINGS, before);
          await deploy({ wait: "60s" });
        }
        return null;
      },
      wrong: [
        { name: "один раз перезапустили руками", run: "./deploy.sh; kubectl rollout restart deployment price; kubectl rollout status deployment price --timeout=30s" },
        { name: "скидку вписали в описание копий", edit: `manifests/price.yaml
           envFrom:
             - configMapRef:
                 name: tours-settings
+          env:
+            - name: DISCOUNT
+              value: "10"` },
        { name: "скрипт удаляет одну копию", edit: `deploy.sh
 kubectl apply -f manifests/
+kubectl delete "$(kubectl get pods -l app=price -o name | head -1)"` },
        { name: "замена копий раньше новых настроек", edit: `deploy.sh
+kubectl rollout restart deployment price || true
 kubectl apply -f manifests/` },
        { name: "скрипт перезапускает не ту программу", edit: `deploy.sh
 kubectl apply -f manifests/
+kubectl rollout restart deployment site` },
      ],
      right: [
        { name: "отпечаток настроек в описании копий", edit: `deploy.sh
 kubectl apply -f manifests/
+print=$(sha1sum manifests/settings.yaml | cut -d' ' -f1)
+kubectl patch deployment price -p "{\\"spec\\":{\\"template\\":{\\"metadata\\":{\\"annotations\\":{\\"settings\\":\\"$print\\"}}}}}"` },
        { name: "настройка файлом", edit: `manifests/price.yaml
           envFrom:
             - configMapRef:
                 name: tours-settings
+          env:
+            - name: DISCOUNT_FILE
+              value: /settings/DISCOUNT
+          volumeMounts:
+            - name: settings
+              mountPath: /settings

     spec:
+      volumes:
+        - name: settings
+          configMap:
+            name: tours-settings
       containers:` },
        { name: "скрипт заменяет все программы", edit: `deploy.sh
 kubectl apply -f manifests/
+kubectl rollout restart deployment site api price sms` },
      ],
    },
    {
      async probe() {
        const book = () => visit("/api/bookings", { method: "POST", body: { walk: "roofs", guest: "Проверка" } });
        // Вечер: старый пароль выключили, все прежние соединения закрыли.
        await base(`passwords?is=${NEW}`);
        await sleep(2500);
        const ok = await until(async () => (await copies("api")).length >= 2 && (await copies("api")).every(({ ready }) => ready), 12_000);
        const answers = [];
        for (let i = 0; i < 10; i += 1) answers.push(await book());
        const bad = answers.filter(({ status }) => status !== 201);
        await base(`passwords?${DAY}${BROKEN}`);
        if (bad.length > 0) return `Старый пароль базы выключили. Гости отправили десять броней, не принято ${bad.length}: ${describe(bad[0])}.`;
        if (ok === null) return "Старый пароль базы выключили. Брони пока принимаются, но работают не все копии api.";
        return null;
      },
      wrong: [
        { name: "вернули старый пароль", edit: `manifests/settings.yaml
-data:
-  BASE_PASSWORD: bm92eWotcHJpYm95Cg==
+stringData:
+  BASE_PASSWORD: "morskoy-briz"` },
        { name: "вписали пароль в data как есть", edit: `manifests/settings.yaml
-  BASE_PASSWORD: bm92eWotcHJpYm95Cg==
+  BASE_PASSWORD: novyj-priboy` },
        { name: "закодировали ещё раз, снова через echo", edit: `manifests/settings.yaml
-  BASE_PASSWORD: bm92eWotcHJpYm95Cg==
+  BASE_PASSWORD: "bm92eWotcHJpYm95Cg=="` },
        { name: "готовность больше не спрашивает о базе", edit: `manifests/api.yaml
-              path: /ready
+              path: /alive` },
      ],
      right: [
        { name: "закодировали без лишнего символа", edit: `manifests/settings.yaml
-  BASE_PASSWORD: bm92eWotcHJpYm95Cg==
+  BASE_PASSWORD: bm92eWotcHJpYm95` },
      ],
    },
    {
      async probe() {
        const added = await visit("/cart", { method: "POST", body: { items: ["roofs"] } });
        if (added.status !== 201) return `Гость положил прогулку в корзину: ${describe(added)}.`;
        const { id } = JSON.parse(added.text);
        const [copy] = await copies("cart");
        const look = async () => (await visit(`/cart?id=${id}`)).status;
        await tell(copy.name, "forward?hours=48");
        if ((await look()) !== 200) return "Гость положил прогулку в корзину и вернулся через двое суток. Корзина пуста, а должна храниться трое.";
        await tell(copy.name, "forward?hours=26");
        if ((await look()) === 200) return "Через двое суток корзина на месте. Но она на месте и через трое суток с лишним, а места на прогулках держать столько нельзя.";
        return null;
      },
      wrong: [
        { name: "поменяли умолчание внутри чужого чарта", edit: `cart/values.yaml
-keepHours: 24
+keepHours: 72` },
        { name: "helm upgrade руками", run: "./deploy.sh; helm upgrade cart ./cart --set keepHours=72; kubectl rollout status deployment cart --timeout=30s" },
        { name: "навсегда", edit: `deploy.sh
-helm upgrade --install cart ./cart -f cart-values.yaml --set keepHours=24
+helm upgrade --install cart ./cart -f cart-values.yaml --set keepHours=9999` },
        { name: "ключ --set убрали вместе с файлом значений", edit: `deploy.sh
-helm upgrade --install cart ./cart -f cart-values.yaml --set keepHours=24
+helm upgrade --install cart ./cart` },
      ],
      right: [
        { name: "поправили сам ключ", edit: `deploy.sh
-helm upgrade --install cart ./cart -f cart-values.yaml --set keepHours=24
+helm upgrade --install cart ./cart -f cart-values.yaml --set keepHours=72` },
      ],
    },
  ],
};
