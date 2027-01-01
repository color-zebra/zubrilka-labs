import { demandRules, play } from "../../cli/rules.mjs";
import { nameOf, PROGRAMS, world } from "./week.mjs";

const pages = (calls) => calls.filter(({ severity }) => severity === "page");
const clock = (minutes) => `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(Math.floor(minutes) % 60).padStart(2, "0")}`;
const DAY = { gavan: 480, topol: 120, mayak: 3 };
const NIGHT = { gavan: 20, topol: 4, mayak: 1 / 3 };
const NO_RULES = "Ни одно правило с severity: page не сработало ни разу.";

const SHARE = `-          sum(rate(shop_requests_total{result="bad"}[5m]))
-            / sum(rate(shop_requests_total[5m])) > 0.1
-        for: 5m`;
const BY = `-          sum by (customer) (rate(shop_requests_total{result="bad"}[5m]))
-            / sum by (customer) (rate(shop_requests_total[5m])) > 0.1`;
const TRIFLES = ["У {{ $labels.customer }} шесть часов держатся редкие ошибки", "{{ $labels.job }} перезапустилась", "{{ $labels.job }} занимает много памяти", "{{ $labels.job }} занимает почти целое ядро", "Много запросов к несуществующим отелям"];
const relabel = (list, severity = "ticket") => list.map((summary) => `-        labels: { severity: page }\n+        labels: { severity: ${severity} }\n         annotations: { summary: "${summary}" }`).join("\n\n");

export default {
  title: "Правила тревог",
  ready: "Правила — в файле breakfast/rules.yml. Как их видит Prometheus: http://localhost:54821/alerts",
  tasks: [
    {
      note: "Проигрываю четыре дня, в каждом ломается меню у одного из отелей…",
      async probe() {
        await demandRules();
        const START = 60;
        const hotels = [["gavan", DAY], ["topol", DAY], ["mayak", DAY], ["briz", { ...DAY, briz: 6 }]];
        const days = await play(hotels.map(([broken, rates]) => world({ minutes: 90, rates, happened: [{ broken, from: START, to: 90 }] })));
        for (const [i, [hotel]] of hotels.entries()) {
          const calls = pages(days[i]);
          const early = calls.find(({ from }) => from < START);
          if (early) return `Ещё ничего не сломалось, у отелей обычная доля ошибок, полпроцента, — а правило ${early.alertname} уже звонит.`;
          if (calls.length === 0) return `Меню ${nameOf(hotel)} не открывается полчаса подряд ни у кого. Звонка нет.${hotel === "briz" ? " А у трёх прежних отелей был. «Бриз» подключили вчера." : ""}`;
          const named = calls.filter(({ customer }) => customer === hotel);
          if (named.length === 0) return `Меню ${nameOf(hotel)} не открывается, и звонок был. Но чьё это меню, в нём не сказано: метки customer="${hotel}" у тревоги нет.`;
          const waited = named[0].from - START;
          if (waited > 5) return `Меню ${nameOf(hotel)} не открывается ни у кого. Звонок — через ${waited} мин. Нужно не позже чем через пять.`;
          const other = calls.find(({ customer, from }) => customer && customer !== hotel && from > START);
          if (other) return `Сломалось меню ${nameOf(hotel)}, а звонок пришёл ещё и из-за ${nameOf(other.customer)}. Там всё работает.`;
        }
        return null;
      },
      wrong: [
        { name: "порог на всех вместе стал ниже", why: /не сказано|уже звонит/, edit: `rules.yml
-            / sum(rate(shop_requests_total[5m])) > 0.1
-        for: 5m
+            / sum(rate(shop_requests_total[5m])) > 0.004
+        for: 1m` },
        { name: "вписали «Маяк»", why: /«Гавани»[^]*Звонка нет/, edit: `rules.yml
${SHARE}
+          sum by (customer) (rate(shop_requests_total{result="bad", customer="mayak"}[5m]))
+            / sum by (customer) (rate(shop_requests_total{customer="mayak"}[5m])) > 0.1
+        for: 1m` },
        { name: "перечислили трёх заказчиков", why: /«Бриза»/, edit: `rules.yml
${SHARE}
+          sum by (customer) (rate(shop_requests_total{result="bad", customer=~"gavan|topol|mayak"}[5m]))
+            / sum by (customer) (rate(shop_requests_total[5m])) > 0.1
+        for: 1m` },
        { name: "заказчики отдельно, а ждать по-прежнему пять минут", why: /Нужно не позже/, edit: `rules.yml
${SHARE}
+          sum by (customer) (rate(shop_requests_total{result="bad"}[5m]))
+            / sum by (customer) (rate(shop_requests_total[5m])) > 0.1
+        for: 5m` },
        { name: "делят на запросы всех", why: /Звонка нет|Нужно не позже/, edit: `rules.yml
${SHARE}
+          sum by (customer) (rate(shop_requests_total{result="bad"}[5m]))
+            / on () group_left () sum(rate(shop_requests_total[5m])) > 0.1
+        for: 1m` },
        { name: "забыли скобку", why: /не принял rules.yml/, edit: `rules.yml
-          sum(rate(shop_requests_total{result="bad"}[5m]))
+          sum by (customer) (rate(shop_requests_total{result="bad"}[5m])` },
      ],
      right: [
        { name: "окно две минуты, ждать не нужно", edit: `rules.yml
${SHARE}
+          sum by (customer) (rate(shop_requests_total{result="bad"}[2m]))
+            / sum by (customer) (rate(shop_requests_total[2m])) > 0.3
+        for: 30s` },
      ],
    },
    {
      note: "Проигрываю ночь с одной ошибкой и ночь, когда не открывается ничего…",
      async probe() {
        await demandRules();
        // Семь спокойных часов, потом по одной ошибке у двух отелей, потом у «Маяка» не открывается ничего.
        const [LONELY, OTHER, OUTAGE] = [420, 450, 540];
        const happened = [{ error: "mayak", from: LONELY }, { error: "topol", from: OTHER }, { broken: "mayak", from: OUTAGE, to: 660 }];
        const [night, day] = await play([world({ minutes: 660, rates: NIGHT, happened }), world({ minutes: 120, rates: DAY })]);
        const wakes = pages(night);
        const needless = wakes.find(({ from }) => from < OUTAGE);
        const time = (minutes) => clock(minutes - 300); // ночь начинается в семь вечера
        if (needless) return `В ${time(needless.from <= OTHER ? LONELY : OTHER)} у ${nameOf(needless.customer ?? "mayak")} один раз не открылось меню, со второго раза открылось. Гостей ночью мало, это был единственный запрос за несколько минут. Дежурного подняли: ${needless.alertname}.`;
        const noise = pages(day)[0];
        if (noise) return `Ночью теперь тихо. А днём правило ${noise.alertname} звонит, хотя у отелей обычная доля ошибок, полпроцента: у «Гавани» это две-три ошибки в минуту.`;
        const called = wakes.find(({ customer }) => customer === "mayak") ?? wakes[0];
        if (!called) return "Одна ошибка ночью больше не будит. Но потом у «Маяка» перестало открываться всё, за два часа это сорок гостей, а звонка нет.";
        const waited = called.from - OUTAGE;
        if (waited > 30) return `Одна ошибка ночью больше не будит. Но потом у «Маяка» перестало открываться всё, а звонок — только через ${waited} мин. Нужно не позже чем через полчаса.`;
        return null;
      },
      wrong: [
        { name: "ждать час", why: /только через|звонка нет/, edit: `rules.yml
-        for: 1m
+        for: 1h` },
        { name: "только число ошибок, без доли", why: /две-три ошибки в минуту/, edit: `rules.yml
${BY}
+          sum by (customer) (increase(shop_requests_total{result="bad"}[30m])) >= 3` },
        { name: "не меньше ста ошибок", why: /звонка нет|только через/, edit: `rules.yml
${BY}
+          sum by (customer) (rate(shop_requests_total{result="bad"}[5m]))
+            / sum by (customer) (rate(shop_requests_total[5m])) > 0.1
+          and sum by (customer) (increase(shop_requests_total{result="bad"}[30m])) >= 100` },
        { name: "«Маяк» убрали из правила", why: /звонка нет|только через|«Тополя»/, edit: `rules.yml
${BY}
+          sum by (customer) (rate(shop_requests_total{result="bad", customer!="mayak"}[5m]))
+            / sum by (customer) (rate(shop_requests_total[5m])) > 0.1` },
        { name: "порог доли поднят до половины", why: /один раз не открылось/, edit: `rules.yml
-            / sum by (customer) (rate(shop_requests_total[5m])) > 0.1
+            / sum by (customer) (rate(shop_requests_total[5m])) > 0.5` },
      ],
      right: [
        { name: "дневное правило и отдельное ночное", edit: `rules.yml
-            / sum by (customer) (rate(shop_requests_total[5m])) > 0.1
+            / sum by (customer) (rate(shop_requests_total[5m])) > 0.1
+          and sum by (customer) (increase(shop_requests_total{result="bad"}[5m])) > 5

+      - alert: ShopErrorsNight
+        expr: |
+          sum by (customer) (increase(shop_requests_total{result="bad"}[30m]))
+            / sum by (customer) (increase(shop_requests_total[30m])) > 0.2
+          and sum by (customer) (increase(shop_requests_total{result="bad"}[30m])) >= 3
+        labels: { severity: page }
       # Программа не отвечает.` },
      ],
    },
    {
      note: "По очереди выключаю каждую программу двумя способами…",
      async probe() {
        await demandRules();
        const START = 30;
        const ways = PROGRAMS.flatMap((program) => ["silent", "gone"].map((way) => ({ program, way })));
        const stories = ways.map(({ program, way }) => world({ minutes: 50, rates: DAY, happened: [{ [way]: program, from: START, to: 50 }] }));
        // Обычная выкатка: программы нет полминуты.
        const release = world({ minutes: 50, rates: DAY, happened: PROGRAMS.map((program, i) => ({ silent: program, from: 10 + i * 8, to: 10.5 + i * 8 })) });
        const results = await play([...stories, release]);
        for (const [i, { program, way }] of ways.entries()) {
          const what = way === "silent" ? `Программа ${program} перестала отвечать` : `Программа ${program} пропала из списка целей, за которыми смотрит Prometheus`;
          const calls = pages(results[i]);
          const early = calls.find(({ from }) => from < START);
          if (early) return `Все четыре программы работают, а правило ${early.alertname} звонит.`;
          const own = calls.find(({ job }) => job === program);
          if (!own && calls.length > 0) return `${what}. Звонок был: ${calls[0].alertname}. Но какая программа замолчала, в нём не сказано: метки job="${program}" у тревоги нет.`;
          if (!own) return `${what}. Прошло двадцать минут, звонка нет.`;
          if (own.from - START > 5) return `${what}. Звонок — через ${own.from - START} мин, нужно не позже чем через пять.`;
        }
        const hasty = pages(results.at(-1))[0];
        if (hasty) return `Молчащую программу правило замечает. Но оно звонит и при обычной выкатке, когда программы нет полминуты: ${hasty.alertname}.`;
        return null;
      },
      wrong: [
        { name: "absent без имени программы", why: /пропала из списка/, edit: `rules.yml
-        expr: up == 0
+        expr: up == 0 or absent(up)` },
        { name: "только courier", why: /shop пропала/, edit: `rules.yml
-        expr: up == 0
+        expr: up == 0 or absent(up{job="courier"})` },
        { name: "absent с отбором сразу всех", why: /пропала из списка/, edit: `rules.yml
-        expr: up == 0
+        expr: up == 0 or absent(up{job=~"shop|menu|orders|courier"})` },
        { name: "звонит сразу, не ждёт", why: /выкатке/, edit: `rules.yml
-        expr: up == 0
-        for: 2m
+        expr: up == 0 or absent(up{job="shop"}) or absent(up{job="menu"}) or absent(up{job="orders"}) or absent(up{job="courier"})` },
        { name: "считают, сколько программ работает", why: /не сказано/, edit: `rules.yml
-        expr: up == 0
+        expr: count(up == 1) < 4` },
      ],
      right: [
        { name: "пропавшую находят по прошлому часу", edit: `rules.yml
-        expr: up == 0
+        expr: up == 0 or (up offset 10m unless up)` },
        { name: "отдельное правило на каждую", edit: `rules.yml
+      - { alert: NoShop, expr: 'absent(up{job="shop"})', for: 1m, labels: { severity: page } }
+      - { alert: NoMenu, expr: 'absent(up{job="menu"})', for: 1m, labels: { severity: page } }
+      - { alert: NoOrders, expr: 'absent(up{job="orders"})', for: 1m, labels: { severity: page } }
+      - { alert: NoCourier, expr: 'absent(up{job="courier"})', for: 1m, labels: { severity: page } }
       # Программа не отвечает.` },
      ],
    },
    {
      note: "Проигрываю неделю: три беды и пять мелочей…",
      async probe() {
        await demandRules();
        const day = (number, hour, minute = 0) => (number - 1) * 1440 + hour * 60 + minute;
        const DAYS = ["в понедельник", "во вторник", "в среду", "в четверг", "в пятницу", "в субботу", "в воскресенье"];
        const when = (at) => `${DAYS[Math.floor(at / 1440)]} в ${clock(at)}`;
        const troubles = [
          { text: "у «Маяка» час не открывалось меню", broken: "mayak", from: day(2, 11), to: day(2, 12), task: 1 },
          { text: "courier час не работала", silent: "courier", from: day(4, 6), to: day(4, 7), task: 3 },
          { text: "кухня два часа не получала заказы, их скопилось шестьдесят", stuck: 60, from: day(6, 20), to: day(6, 22) },
        ];
        const trifles = [
          { text: "orders перезапустилась сама и работает дальше", restarted: "orders", from: day(1, 3) },
          { text: "menu четыре часа занимала много памяти", memory: "menu", from: day(2, 2), to: day(2, 6) },
          { text: "кто-то час открывал адреса отелей, которых у нас нет", strangers: 180, from: day(3, 4), to: day(3, 5) },
          { text: "shop пятьдесят минут занимала целое ядро, гости этого не заметили", cpu: "shop", from: day(5, 5), to: day(5, 5, 50) },
          { text: "у «Тополя» с утра до вечера не открывалось одно меню из пятидесяти", broken: "topol", share: 0.02, from: day(7, 8), to: day(7, 20) },
        ];
        const STEP = 60;
        const EVERY = 10;
        const [calls] = await play([world({ minutes: 7 * 1440, step: STEP, rates: { gavan: 60, topol: 30, mayak: 2 }, happened: [...troubles, ...trifles] })], { step: STEP, every: EVERY });
        // После беды тревога ещё звучит: окна в правилах длинные.
        const during = ({ from, to = from }, call, tail = 60) => call.from >= from && call.from <= to + tail;
        const rings = pages(calls);
        const said = [];
        for (const trouble of troubles) {
          if (rings.some((call) => during(trouble, call, 0))) continue;
          const quiet = calls.find((call) => during(trouble, call, 0) && call.severity !== "page");
          said.push(`Проспали: ${when(trouble.from)} ${trouble.text}. ${quiet ? `Правило ${quiet.alertname} сработало, но с severity: ${quiet.severity ?? "нет"}.` : `Ни одно правило не сработало.${trouble.task ? ` Сначала задание ${trouble.task}.` : ""}`}`);
        }
        const needless = rings.filter((call) => !troubles.some((trouble) => during(trouble, call)));
        if (needless.length > 0) {
          said.push(`Звонков, с которыми ночью делать нечего: ${needless.length}.`);
          for (const trifle of trifles) {
            const ring = needless.find((call) => during(trifle, call, 400));
            if (ring) said.push(`  ${when(trifle.from)} ${trifle.text} — ${ring.alertname}`);
          }
          if (said.length === 1) said.push(...needless.slice(0, 5).map((call) => `  ${when(call.from)} ${call.alertname}`));
        }
        if (said.length > 0) return said;
        for (const trifle of trifles) {
          if (calls.some((call) => during(trifle, call, 400) && call.severity === "ticket")) continue;
          said.push(`Потеряли: ${when(trifle.from)} ${trifle.text}. В список дел (severity: ticket) это не попало.`);
        }
        return said;
      },
      wrong: [
        { name: "удалили шумные правила", why: /Потеряли/, run: `node -e '
          const fs = require("node:fs"); const text = fs.readFileSync("rules.yml", "utf8");
          fs.writeFileSync("rules.yml", text.slice(0, text.indexOf("      # Ошибок немного")));'` },
        { name: "всем поставили ticket", why: /Проспали/, run: "sed -i 's/severity: page }/severity: ticket }/' rules.yml" },
        { name: "застрявшие заказы тоже в список дел", why: /Проспали: в субботу/, edit: `rules.yml\n${relabel([...TRIFLES, "Кухня не получает заказы, ждут {{ $value }}"])}` },
        { name: "редкие ошибки оставили звонком", why: /воскресенье[^]*ErrorsSlowly/, edit: `rules.yml\n${relabel(TRIFLES.slice(1))}` },
        { name: "своё слово вместо ticket", why: /Потеряли/, edit: `rules.yml\n${relabel(TRIFLES, "info")}` },
      ],
      right: [],
    },
  ],
};
