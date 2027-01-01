import { crowd, door, grown, logs, series, spoil, sql, total, until, visit } from "../../cli/world.mjs";

const METRIC = "shop_requests_total";
const many = (count, path) => Array.from({ length: count }, (_, i) => (typeof path === "function" ? path(i) : path));
const tag = () => Math.random().toString(36).slice(2, 7);

/** На сколько выросли счётчики, пока гости что-то делали. */
async function during(work) {
  const before = await series(METRIC);
  const result = await work();
  const after = await series(METRIC);
  return { rows: grown(before, after), result, added: after.length - before.length };
}
const NO_METRIC = `Гости открывали меню, а ${METRIC} в Prometheus не вырос. Проверьте, что счётчик остался под прежним именем: http://localhost:54821`;

const SHOP_LABEL = `shop.mjs
-  labelNames: ["page", "result"],
+  labelNames: ["page", "customer", "result"],

-  after({ page }, answer) {
-    requests.inc({ page, result: isBad(answer) ? "bad" : "good" });
+  after({ page, params }, answer) {
`;
const MENU_ROWS = '-  const dishes = rows.map(({ id, name, price }) => ({ id, name, price: `${price.toLocaleString("ru")} ₸` }));';

export default {
  title: "Метрики по заказчикам",
  ready: "Меню «Маяка»: http://localhost:54820/mayak/. Prometheus: http://localhost:54821. Файлы — в папке breakfast.",
  seed: "update dishes set price = null where name = 'Бутерброд с сыром'",
  tasks: [
    {
      note: "Роняю меню «Тополя» и спрашиваю Prometheus, у кого ошибки…",
      async probe() {
        const broken = await during(async () => {
          await door("menu", "/faults", [{ path: "/menu/topol", status: 500 }]);
          await crowd([...many(12, "/topol/"), ...many(12, "/gavan/")]);
          await door("menu", "/faults", []);
        });
        if (broken.rows.length === 0) return NO_METRIC;
        const named = broken.rows.filter(({ customer }) => customer);
        if (named.length === 0) return `Меню не открылось у «Тополя», а по ${METRIC} видно только, что плохие ответы были. У кого — не видно: метки customer нет.`;
        if (named.length < broken.rows.length && !named.some(({ result }) => result === "good")) return "У плохих ответов метка customer есть, а у хороших нет. Сколько ошибок у «Тополя», видно, а какую долю гостей они задели — уже не посчитать.";
        if (total(named, { customer: "topol", result: "bad" }) < 12 || total(named, { customer: "gavan", result: "good" }) < 12 || total(named, { customer: "gavan", result: "bad" }) > 0) {
          return `Двенадцать гостей «Тополя» (topol) получили ошибку, двенадцать гостей «Гавани» (gavan) открыли меню. А по счётчику вышло так:\n${named.map(({ customer, result, value }) => `    customer="${customer}" result="${result}": ${value}`).join("\n")}`;
        }

        // Рядов должно быть столько, сколько заказчиков, а не сколько гостей и чужих ссылок.
        const guests = await during(() => crowd(many(500, (i) => `/topol/?room=${1000 + i}`)));
        if (guests.added > 10) return `Метка показывает, у кого ошибки. Но в «Тополь» зашли пятьсот гостей, и у ${METRIC} прибавилось рядов: ${guests.added}. За месяц их наберётся столько, что Prometheus не хватит памяти.`;
        const strangers = await during(async () => {
          await crowd(many(200, (i) => `/${tag()}${i}/`));
          await crowd(many(20, (i) => `/${tag()}${i}/order`), { body: { dish: "1", room: "1" } });
        });
        if (strangers.added > 10) return `Метка показывает, у кого ошибки. Но кто-то открыл двести адресов, которых у нас нет, вроде /${tag()}/, и у ${METRIC} прибавилось рядов: ${strangers.added}. Каждая опечатка в ссылке заводит новый ряд, и так любой желающий забьёт Prometheus память.`;

        return spoil(async () => {
          await sql`insert into customers (id, name) values ('briz', 'Бриз')`;
          await sql`insert into dishes (customer, name, price) values ('briz', 'Каша с тыквой', 1300)`;
          // Список отелей можно держать в программе и обновлять из базы, поэтому ждём.
          const seen = await until(async () => {
            const fresh = await during(() => crowd(many(5, "/briz/")));
            return total(fresh.rows, { customer: "briz", result: "good" }) >= 5;
          }, 12_000, 500);
          return seen ? null : "С тремя отелями всё верно. Но мы завели в базе четвёртого заказчика, «Бриз» (briz), и десять секунд открывали его меню, а в метрике его не нашли.";
        });
      },
      wrong: [
        { name: "метка только у ошибок", why: /у хороших нет/, edit: `${SHOP_LABEL}+    if (isBad(answer)) requests.inc({ page, customer: params.customer, result: "bad" });
+    else requests.inc({ page, result: "good" });` },
        { name: "метка — гость", why: /метки customer нет/, edit: `shop.mjs
-  labelNames: ["page", "result"],
+  labelNames: ["page", "room", "result"],

-  after({ page }, answer) {
-    requests.inc({ page, result: isBad(answer) ? "bad" : "good" });
+  after({ page, query }, answer) {
+    requests.inc({ page, room: query.room, result: isBad(answer) ? "bad" : "good" });` },
        { name: "и заказчик, и гость", why: /пятьсот гостей/, edit: `shop.mjs
-  labelNames: ["page", "result"],
+  labelNames: ["page", "customer", "room", "result"],

-  after({ page }, answer) {
-    requests.inc({ page, result: isBad(answer) ? "bad" : "good" });
+  after({ page, params, query }, answer) {
+    requests.inc({ page, customer: params.customer, room: query.room, result: isBad(answer) ? "bad" : "good" });` },
        { name: "метка прямо из адреса", why: /адресов, которых у нас нет/, edit: `${SHOP_LABEL}+    requests.inc({ page, customer: params.customer, result: isBad(answer) ? "bad" : "good" });` },
        { name: "список отелей вписан в код", why: /четвёртого/, edit: `${SHOP_LABEL}+    const customer = ["gavan", "topol", "mayak"].includes(params.customer) ? params.customer : "unknown";
+    requests.inc({ page, customer, result: isBad(answer) ? "bad" : "good" });` },
        { name: "метку забыли назвать в labelNames", why: /shop упала:[^]*labelNames/, edit: `shop.mjs
-  after({ page }, answer) {
-    requests.inc({ page, result: isBad(answer) ? "bad" : "good" });
+  after({ page, params }, answer) {
+    requests.inc({ page, customer: params.customer, result: isBad(answer) ? "bad" : "good" });` },
        { name: "опечатка в коде", why: /Не запускается shop/, edit: `shop.mjs
-  labelNames: ["page", "result"],
+  labelNames: ["page", "customer", "result",` },
      ],
      right: [
        { name: "чужие адреса не считаются совсем", edit: `${SHOP_LABEL}+    if (answer.status === 404) return;
+    requests.inc({ page, customer: params.customer, result: isBad(answer) ? "bad" : "good" });` },
        { name: "список отелей из базы, обновляется раз в пять секунд", edit: `${SHOP_LABEL}+    const customer = known.has(params.customer) ? params.customer : "unknown";
+    requests.inc({ page, customer, result: isBad(answer) ? "bad" : "good" });

 import { Counter } from "./lib/metrics.mjs";
+import { sql } from "./lib/base.mjs";
+const known = new Set();
+const refresh = async () => { for (const { id } of await sql\`select id from customers\`) known.add(id); };
+await refresh();
+setInterval(() => refresh().catch(() => {}), 5000);` },
        { name: "имя заказчика кладёт в ответ сама страница", edit: `${SHOP_LABEL}+    requests.inc({ page, customer: answer.customer, result: isBad(answer) ? "bad" : "good" });

-  return { html: menuPage(json, query) };
+  return { html: menuPage(json, query), customer: params.customer };

-  if (status !== 200) return { status: 500, html: sorryPage("Меню сейчас не открывается.") };
+  if (status !== 200) return { status: 500, html: sorryPage("Меню сейчас не открывается."), customer: params.customer };` },
      ],
    },
    {
      note: "Открываю меню как гость и порчу блюдо у другого отеля…",
      async probe() {
        const good = async (customer, except) => (await sql`select id, name from dishes where customer = ${customer} and price is not null order by id`).filter(({ id }) => id !== except);
        const lost = (text, dishes) => dishes.filter(({ name }) => !text.includes(name)).map(({ name }) => `«${name}»`);

        const mayak = await visit("/mayak/");
        if (mayak.status !== 200) return `Гость «Маяка» меню не увидел: ответ ${mayak.status}.`;
        const gone = lost(mayak.text, await good("mayak"));
        if (gone.length > 0) return `Меню «Маяка» открылось, но выбрать в нём можно не всё: нет ${gone.join(", ")}. ${gone.join() === "«Стакан воды»" ? "Вода и правда стоит ноль: она бесплатная." : "С ценой у них всё в порядке."}`;
        const cheap = /Бутерброд с сыром — ([^<]*)/.exec(mayak.text)?.[1];
        if (cheap !== undefined && !/^[1-9]/.test(cheap)) return `Меню «Маяка» открылось, и в нём «Бутерброд с сыром — ${cheap}». Гость закажет его и ничего не заплатит.`;

        return spoil(async () => {
          const since = Date.now();
          const [{ id, name }] = await sql`update dishes set price = null where customer = 'topol' and name = 'Глазунья' returning id, name`;
          const { status, text } = await visit("/topol/");
          if (status !== 200) return `Меню «Маяка» открывается. Но мы стёрли цену у одного блюда «Тополя», «${name}», и теперь меню не открывается у него: ответ ${status}. Завтра без цены окажется ещё чьё-нибудь блюдо.`;
          const missing = lost(text, await good("topol"));
          if (missing.length > 0) return `Мы стёрли цену у одного блюда «Тополя», а из меню пропали и другие: ${missing.join(", ")}.${missing.includes("«Стакан воды»") && missing.length === 1 ? " Вода и правда стоит ноль: она бесплатная." : ""}`;
          if (text.includes(name)) return `Мы стёрли цену у блюда «${name}», а в меню оно осталось: «${/Глазунья[^<]*/.exec(text)[0]}». Заказать его сейчас нельзя, показывать тоже не нужно.`;
          const found = await until(async () => (await logs('{program="menu"}', since)).find((row) => row.customer === "topol" && row.dish === String(id)), 4000, 250);
          if (!found) return `Гостям всё видно. Но блюдо «${name}» пропало из меню молча: в журнале menu нет строки с полями customer="topol" и dish="${id}". О том, что цены нет, «Тополь» узнает от гостей.`;
          return null;
        });
      },
      wrong: [
        { name: "удалили блюдо из базы", why: /у него: ответ 500/, run: `psql -qc "delete from dishes where price is null"` },
        { name: "поставили цену 0", why: /ничего не заплатит/, run: `psql -qc "update dishes set price = 0 where price is null"` },
        { name: "вписали цену в базу, код прежний", why: /у него: ответ 500/, run: `psql -qc "update dishes set price = 900 where price is null"` },
        { name: "пустая цена считается нулём", why: /ничего не заплатит/, edit: `menu.mjs
${MENU_ROWS}
+  const dishes = rows.map(({ id, name, price }) => ({ id, name, price: \`\${(price ?? 0).toLocaleString("ru")} ₸\` }));` },
        { name: "поймали ошибку и отдали пустое меню", why: /выбрать в нём можно не всё/, edit: `menu.mjs
${MENU_ROWS}
+  let dishes = [];
+  try {
+    dishes = rows.map(({ id, name, price }) => ({ id, name, price: \`\${price.toLocaleString("ru")} ₸\` }));
+  } catch {}` },
        { name: "вместе с испорченным пропала бесплатная вода", why: /Стакан воды/, edit: `menu.mjs
${MENU_ROWS}
+  const dishes = rows.filter(({ price }) => price).map(({ id, name, price }) => ({ id, name, price: \`\${price.toLocaleString("ru")} ₸\` }));` },
        { name: "блюдо пропало молча", why: /молча/, edit: `menu.mjs
${MENU_ROWS}
+  const dishes = rows.filter(({ price }) => price !== null).map(({ id, name, price }) => ({ id, name, price: \`\${price.toLocaleString("ru")} ₸\` }));` },
      ],
      right: [
        { name: "ловит ошибку каждого блюда отдельно", edit: `menu.mjs
 import { serve } from "./lib/http.mjs";
+import { log } from "./lib/log.mjs";

${MENU_ROWS}
+  const dishes = rows.flatMap(({ id, name, price }) => {
+    try {
+      return [{ id, name, price: \`\${price.toLocaleString("ru")} ₸\` }];
+    } catch (error) {
+      log.error(error.message, { customer: params.customer, dish: id });
+      return [];
+    }
+  });` },
        { name: "отбирает запросом, о пропавших пишет отдельно", edit: `menu.mjs
 import { serve } from "./lib/http.mjs";
+import { log } from "./lib/log.mjs";

-  const rows = await sql\`select id, name, price from dishes where customer = \${customer.id} order by id\`;
+  const rows = await sql\`select id, name, price from dishes where customer = \${customer.id} and price is not null order by id\`;
+  for (const { id } of await sql\`select id from dishes where customer = \${customer.id} and price is null\`) log.info("нет цены", { customer: customer.id, dish: id });` },
      ],
    },
    {
      note: "Опустошаю меню у одного отеля и закрываю кухню у другого…",
      async probe() {
        return spoil(async () => {
          const usual = await during(() => crowd(many(5, "/gavan/")));
          if (usual.rows.length === 0) return NO_METRIC;
          if (total(usual.rows, { result: "bad" }) > 0) return "Обычное меню «Гавани», где всё на месте, посчитано плохим ответом.";

          await sql`delete from dishes where customer = 'topol'`;
          const empty = await during(() => crowd(many(5, "/topol/")));
          if (total(empty.rows, { result: "bad" }) < 5) return `Кухня «Тополя» работает, а меню у неё пустое: выбрать нечего. Пять гостей увидели такую страницу, и ${METRIC} посчитал эти ответы хорошими. На графике всё спокойно.`;

          await sql`update customers set kitchen_open = false where id = 'gavan'`;
          const closed = await during(() => crowd(many(5, "/gavan/")));
          if (closed.result.some(({ status, text }) => status !== 200 || !text.includes("кухня не работает"))) return "Кухня «Гавани» сегодня закрыта, и гость должен это прочесть. А он увидел другую страницу.";
          if (total(closed.rows, { result: "bad" }) > 0) return "Пустое меню «Тополя» посчитано плохим, верно. Но у «Гавани» кухня просто закрыта, меню там и должно быть пустым, а эти ответы тоже записаны в плохие. Каждый выходной будет выглядеть как авария.";
          return null;
        });
      },
      wrong: [
        { name: "плохо — всё, что не 200", why: /выбрать нечего/, edit: `shop.mjs
-const isBad = ({ status = 200 }) => status >= 500;
+const isBad = ({ status = 200 }) => status !== 200 && status !== 201 && status !== 404;` },
        { name: "любой пустой список — плохо", why: /просто закрыта/, edit: `shop.mjs
-  return { html: menuPage(json, query) };
+  return { html: menuPage(json, query), empty: json.dishes.length === 0 };

-const isBad = ({ status = 200 }) => status >= 500;
+const isBad = ({ status = 200, empty }) => status >= 500 || empty;` },
        { name: "закрытой кухне отвечают ошибкой", why: /должен это прочесть/, edit: `shop.mjs
-  return { html: menuPage(json, query) };
+  if (json.dishes.length === 0) return { status: 500, html: sorryPage("Меню пустое.") };
+  return { html: menuPage(json, query) };` },
      ],
      right: [
        { name: "пустое меню — ошибка для гостя", edit: `shop.mjs
-  return { html: menuPage(json, query) };
+  if (json.open && json.dishes.length === 0) return { status: 503, html: sorryPage("Меню сейчас не открывается.") };
+  return { html: menuPage(json, query) };` },
        { name: "ошибкой отвечает сама программа menu", edit: `menu.mjs
-  return { json: { name: customer.name, open: true, dishes } };
+  return { status: dishes.length === 0 ? 500 : 200, json: { name: customer.name, open: true, dishes } };` },
      ],
    },
  ],
};
