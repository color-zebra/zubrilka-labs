import { FOLDER } from "../../cli/folder.mjs";
import { breakfasts, door, order, run, sleep, sql, until, visit } from "../../cli/world.mjs";

// Сегодняшние заказы. С девяти утра гости пишут пожелания, и каждый третий заказ остался без доставки.
const TODAY = [
  ["gavan", "204", "Омлет с зеленью"], ["topol", "31", "Глазунья"], ["gavan", "118", "Овсяная каша", "без сахара"],
  ["mayak", "7", "Каша с яблоком"], ["gavan", "305", "Сырники со сметаной", "сметану отдельно\nи вторую ложку"], ["topol", "12", "Блины с творогом"],
  ["gavan", "109", "Сырники со сметаной"], ["gavan", "221", "Омлет с зеленью", "поставить у двери, не стучать"], ["gavan", "115", "Овсяная каша"],
  ["topol", "44", "Чай с лимоном", "лимона побольше"], ["gavan", "402", "Омлет с зеленью"], ["topol", "9", "Глазунья"],
  ["mayak", "3", "Сырники с вареньем", "у ребёнка аллергия на клубнику:\nваренье другое"], ["gavan", "412", "Овсяная каша"], ["gavan", "330", "Сырники со сметаной"],
  ["topol", "18", "Глазунья", "хорошо прожарить"], ["gavan", "216", "Овсяная каша"], ["topol", "27", "Блины с творогом"],
];
const quote = (text) => `'${text.replaceAll("'", "''")}'`;
const seed = `
  alter table jobs add ticket text, add failed_at timestamptz;
  insert into orders (customer, room, dish, day, made_at) values ${TODAY.map(([customer, room, dish], i) => `(${quote(customer)}, ${quote(room)}, ${quote(dish)}, current_date + 1, now() - interval '${(TODAY.length - i) * 11} minutes')`).join(",\n")};
  insert into jobs (order_id, ticket, done_at, failed_at) values ${TODAY.map(([, room, dish, wish], i) => `(${i + 1}, ${quote([room, dish, ...(wish ? [wish] : [])].join("\n"))}, ${wish ? "null" : "now()"}, ${wish ? "now()" : "null"})`).join(",\n")};
`;
/** Заказы, которые застряли ещё до урока. */
const STUCK = TODAY.flatMap(([, , , wish], i) => (wish ? [i + 1] : []));
const NEW_FORMAT = (wish) => String(wish ?? "").trim();

const taken = async (number) => (await breakfasts()).filter((row) => row.order === number);
const arrived = (numbers, ms = 6000) => until(async () => { const list = await breakfasts(); return numbers.every((number) => list.some((row) => row.order === number)); }, ms);
const list = (numbers) => numbers.slice(0, 6).join(", ") + (numbers.length > 6 ? ` и ещё ${numbers.length - 6}` : "");

/** Свои заказы проверка за собой убирает: иначе с каждым запуском отложенных становится больше, и ученик не поймёт, чьи они. */
const tidy = (probe) => async () => {
  const [{ last }] = await sql`select max(id) as last from orders`;
  try {
    return await probe();
  } finally {
    await sql`delete from orders where id > ${last}`;
  }
};

/** Записанное до урока никуда не делось. */
async function untouched() {
  const rows = await sql`select orders.id, jobs.id as job, done_at, failed_at from orders left join jobs on order_id = orders.id where orders.id <= ${TODAY.length}`;
  const gone = STUCK.filter((number) => !rows.some(({ id }) => id === number));
  if (gone.length > 0) return `Новые заказы доходят. Но пропали утренние: ${list(gone)}. Гости их сделали и ждут завтрак.`;
  const kitchen = await breakfasts();
  const lost = STUCK.filter((number) => rows.every(({ id, job, done_at: done }) => id !== number || job === null || done !== null) && !kitchen.some((row) => row.order === number));
  if (lost.length > 0) return `Новые заказы доходят. Но утренние задания стёрты или отмечены доставленными, а на кухне их нет: заказы ${list(lost)}. Теперь о них никто не вспомнит.`;
  return null;
}

export default {
  title: "Откат и переключатель",
  ready: "С утра гостям предлагают написать пожелание: http://localhost:54820/gavan/. Отложенные задания: psql -c 'select * from jobs where failed_at is not null'",
  seed,
  tasks: [
    {
      note: "Заказываю завтраки у всех трёх отелей…",
      probe: tidy(async () => {
        const orders = [["gavan", { room: "210" }], ["topol", { room: "15", wish: "без соли" }], ["mayak", { room: "4", wish: "" }], ["gavan", { room: "330", wish: "кофе в термосе" }], ["topol", { room: "22" }]];
        const made = [];
        for (const [customer, fields] of orders) made.push({ ...(await order(customer, fields)), ...fields });
        const refused = made.find(({ number }) => !number);
        if (refused) return `Заказ не принят: ответ ${refused.status}. Пока чинят доставку, завтрак не заказать вообще никому.`;
        if (!(await arrived(made.map(({ number }) => number)))) {
          const kitchen = await breakfasts();
          const late = made.filter(({ number }) => !kitchen.some((row) => row.order === number));
          const [aside] = await sql`select count(*) from jobs where order_id = any(string_to_array(${late.map(({ number }) => number).join(",")}, ',')::bigint[]) and failed_at is not null`;
          return `Приняли пять новых заказов, до кухни доехало ${made.length - late.length}. ${aside.count > 0 ? "Остальные courier отложила." : "Остальных там нет."}`;
        }
        for (const { number, wish } of made) {
          const [row] = await taken(number);
          const page = await visit("/gavan/");
          if (wish && page.text.includes('name="wish"') && NEW_FORMAT(row.wish) !== wish) return `Заказы доезжают. Но пожелание «${wish}» к заказу ${number} гость написал, а кухня получила завтрак без него.`;
        }
        return untouched();
      }),
      wrong: [
        { name: "очистили очередь заданий, новинка включена", why: /доехало/, run: `psql -qc "delete from jobs where failed_at is not null"` },
        { name: "новинку выключили, а застрявшее стёрли", why: /никто не вспомнит/, edit: `switches.json\n-  "wishes": true\n+  "wishes": false`, run: `psql -qc "delete from jobs where failed_at is not null"` },
        { name: "застрявшее отметили доставленным", why: /никто не вспомнит/, edit: `switches.json\n-  "wishes": true\n+  "wishes": false`, run: `psql -qc "update jobs set done_at = now() where failed_at is not null"` },
        { name: "удалили заказы с пожеланиями", why: /пропали утренние/, edit: `switches.json\n-  "wishes": true\n+  "wishes": false`, run: `psql -qc "delete from orders where id in (select order_id from jobs where failed_at is not null)"` },
        { name: "выключили приём заказов", why: /не заказать вообще никому/, edit: `switches.json\n-  "orders": true,\n+  "orders": false,` },
        { name: "courier выбрасывает пожелание", why: /получила завтрак без него/, edit: `courier.mjs
-  if (lines.length !== 2) throw new Error(\`в задании строк: \${lines.length}, а должно быть две\`);` },
      ],
      right: [
        { name: "сразу починили courier", edit: `courier.mjs
-  const lines = ticket.split("\\n");
-  if (lines.length !== 2) throw new Error(\`в задании строк: \${lines.length}, а должно быть две\`);
-  const [room, dish] = lines;
+  const [room, dish, ...wish] = ticket.split("\\n");

-  return { room, dish };
+  return { room, dish, wish: wish.join("\\n") };` },
      ],
    },
    {
      note: "Заказываю с разными пожеланиями и подкладываю нечитаемое задание…",
      probe: tidy(async () => {
        const page = await visit("/gavan/");
        if (!page.text.includes('name="wish"')) return "На странице меню негде написать пожелание: новинка выключена.";
        const wishes = ["без сахара", "", "кофе отдельно\nи две ложки", `Пожалуйста, ${"очень ".repeat(300)}горячий чай`, "сыр; хлеб, \"масло\" — врозь", "  \n\nна воде"];
        // Задание, которое не прочесть никому: в нём ни апартамента, ни блюда.
        const [broken] = await sql`insert into orders (customer, room, dish, day) values ('topol', '', '', current_date + 1) returning id`;
        await sql`insert into jobs (order_id, ticket) values (${broken.id}, '')`;
        const made = [];
        for (const wish of wishes) made.push({ wish, ...(await order("gavan", { wish })) });
        const refused = made.find(({ number }) => !number);
        if (refused) return `Заказ с пожеланием «${refused.wish.slice(0, 40)}» не принят: ответ ${refused.status}.`;
        const all = await arrived(made.map(({ number }) => number), 8000);
        const kitchen = await breakfasts();
        const ids = made.map(({ number }) => number).join(",");
        const [marked] = await sql`select order_id as order from jobs where order_id = any(string_to_array(${ids}, ',')::bigint[]) and done_at is not null and not order_id = any(string_to_array(${kitchen.map((row) => row.order).join(",")}, ',')::bigint[])`;
        const [{ left }] = await sql`select count(*) as left from jobs where order_id = ${broken.id} and done_at is null`;
        await sql`delete from orders where id = ${broken.id}`;
        if (marked) return `Заказ ${marked.order} отмечен доставленным, а кухня его не получала. Гость останется без завтрака, и мы об этом не узнаем.`;
        if (!all) {
          const late = made.filter(({ number }) => !kitchen.some((row) => row.order === number));
          if (late.length === made.length) return "В очередь попало одно нечитаемое задание: ни апартамента, ни блюда. За ним встали все остальные, до кухни не доехал ни один заказ.";
          const { wish } = late[0];
          return `Заказ с пожеланием «${wish.slice(0, 40).replaceAll("\n", "⏎")}» принят, а до кухни не доехал.`;
        }
        for (const { number, wish } of made) {
          const got = NEW_FORMAT(kitchen.find((row) => row.order === number).wish);
          if (got !== wish.trim()) return `Гость написал «${wish.trim().slice(0, 40).replaceAll("\n", "⏎")}»${wish.length > 40 ? ` (знаков: ${wish.length})` : ""}, а кухня прочла «${got.slice(0, 40).replaceAll("\n", "⏎")}»${wish.length > 40 ? ` (знаков: ${got.length})` : ""}. О том, что часть пропала, не сказано нигде.`;
        }
        if (left === 0) return "Нечитаемое задание, без апартамента и блюда, отмечено доставленным. Кухня его не видела, а мы о нём больше не узнаем.";
        return null;
      }),
      wrong: [
        { name: "новинку не включили", why: /новинка выключена/, edit: `courier.mjs
-  if (lines.length !== 2) throw new Error(\`в задании строк: \${lines.length}, а должно быть две\`);` },
        { name: "взяли только первую строку пожелания", why: /и две ложки|О том, что часть пропала/, edit: `courier.mjs
-  if (lines.length !== 2) throw new Error(\`в задании строк: \${lines.length}, а должно быть две\`);
-  const [room, dish] = lines;
+  const [room, dish, wish] = lines;

-  return { room, dish };
+  return { room, dish, wish };

switches.json
-  "wishes": false
+  "wishes": true` },
        { name: "обрезали пожелание до ста знаков", why: /О том, что часть пропала/, edit: `courier.mjs
-  const lines = ticket.split("\\n");
-  if (lines.length !== 2) throw new Error(\`в задании строк: \${lines.length}, а должно быть две\`);
-  const [room, dish] = lines;
+  const [room, dish, ...wish] = ticket.split("\\n");

-  return { room, dish };
+  return { room, dish, wish: wish.join("\\n").slice(0, 100) };

switches.json
-  "wishes": false
+  "wishes": true` },
        { name: "всё, что не прочли, отмечают доставленным", why: /отмечен доставленным, а кухня/, edit: `courier.mjs
-      await sql\`update jobs set failed_at = now() where id = \${id}\`;
+      await sql\`update jobs set done_at = now() where id = \${id}\`;

switches.json
-  "wishes": false
+  "wishes": true` },
        { name: "пожелания читают, а нечитаемое отмечают доставленным", why: /Нечитаемое задание/, edit: `courier.mjs
-  const lines = ticket.split("\\n");
-  if (lines.length !== 2) throw new Error(\`в задании строк: \${lines.length}, а должно быть две\`);
-  const [room, dish] = lines;
+  const [room, dish, ...wish] = ticket.split("\\n");

-  return { room, dish };
+  return { room, dish, wish: wish.join("\\n") };

-      await sql\`update jobs set failed_at = now() where id = \${id}\`;
+      await sql\`update jobs set done_at = now() where id = \${id}\`;

switches.json
-  "wishes": false
+  "wishes": true` },
        { name: "убрали все проверки задания", why: /ни один заказ/, edit: `courier.mjs
-  const lines = ticket.split("\\n");
-  if (lines.length !== 2) throw new Error(\`в задании строк: \${lines.length}, а должно быть две\`);
-  const [room, dish] = lines;
-  if (!room || !dish) throw new Error("в задании нет апартамента или блюда");
-  return { room, dish };
+  const [room, dish, ...wish] = ticket.split("\\n");
+  return { room, dish, wish: wish.join("\\n") };

switches.json
-  "wishes": false
+  "wishes": true` },
      ],
      right: [
        { name: "граница по первым двум переносам", edit: `courier.mjs
-  const lines = ticket.split("\\n");
-  if (lines.length !== 2) throw new Error(\`в задании строк: \${lines.length}, а должно быть две\`);
-  const [room, dish] = lines;
+  const [, room, dish, wish = ""] = /^(.*)\\n(.*)(?:\\n([^]*))?$/.exec(ticket) ?? [];

-  return { room, dish };
+  return { room, dish, wish };

switches.json
-  "wishes": false
+  "wishes": true` },
        { name: "orders пишет JSON, courier читает оба вида", edit: `orders.mjs
-    await sql\`insert into jobs (order_id, ticket, traceparent) values (\${order.id}, \${ticket.join("\\n")}, \${span.traceparent})\`;
+    await sql\`insert into jobs (order_id, ticket, traceparent) values (\${order.id}, \${JSON.stringify({ room, dish: dish.name, wish: isOn("wishes") ? wish : "" })}, \${span.traceparent})\`;

courier.mjs
-  const lines = ticket.split("\\n");
-  if (lines.length !== 2) throw new Error(\`в задании строк: \${lines.length}, а должно быть две\`);
-  const [room, dish] = lines;
+  if (ticket.startsWith("{")) return JSON.parse(ticket);
+  const [room, dish, ...wish] = ticket.split("\\n");

-  return { room, dish };
+  return { room, dish, wish: wish.join("\\n") };

switches.json
-  "wishes": false
+  "wishes": true` },
      ],
    },
    {
      tried: "node redeliver.mjs; node redeliver.mjs",
      note: "Откладываю пять заказов и запускаю redeliver.mjs трижды. В первый раз обрываю его посередине…",
      probe: tidy(async () => {
        const make = async (count, { done }) => {
          const made = [];
          for (let i = 0; i < count; i += 1) {
            const [{ id }] = await sql`insert into orders (customer, room, dish, day) values ('topol', ${String(50 + i)}, 'Глазунья', current_date + 1) returning id`;
            const ticket = `${50 + i}\nГлазунья\nпожелание ${i + 1}`;
            if (done) await sql`insert into jobs (order_id, ticket, done_at) values (${id}, ${ticket}, now())`;
            else await sql`insert into jobs (order_id, ticket, failed_at) values (${id}, ${ticket}, now())`;
            made.push(id);
          }
          return made;
        };
        // Считаем только то, что приедет сейчас: прежний опыт ученика с этим скриптом верному решению не помеха.
        const before = (await breakfasts()).length;
        const delivered = await make(3, { done: true });
        const fresh = await make(5, { done: false });
        const start = (timeout) => run("node", ["redeliver.mjs"], { cwd: FOLDER, timeout, killSignal: "SIGKILL" });
        await door("kitchen", "/slow", 300);
        await start(800);
        await door("kitchen", "/slow", 40);
        for (let time = 2; time <= 3; time += 1) {
          const { code, err } = await start(20_000);
          if (code !== 0) return `redeliver.mjs остановился с ошибкой:\n${err.split("\n").filter((line) => line.trim() && !/^\s+at |node:internal|^Node\.js/.test(line)).slice(0, 5).map((line) => `    ${line.replace(`file://${FOLDER}/`, "")}`).join("\n")}`;
        }
        const wanted = [...fresh, ...STUCK];
        await arrived(wanted, 8000);
        await sleep(700);

        const kitchen = await breakfasts();
        const now = kitchen.slice(before);
        const times = (number) => now.filter((row) => row.order === number).length;
        const again = delivered.filter((number) => times(number) > 0);
        if (again.length > 0) return `Кухня снова получила заказы, которые были доставлены давно: ${list(again)}. Завтрак сделают два раза, и платить за второй придётся нам.`;
        const twice = [...new Set(now.map((row) => row.order))].filter((number) => times(number) > 1);
        if (twice.length > 0) return `Отложенные заказы на кухне есть, но некоторые приехали больше одного раза: ${list(twice)}. Скрипт оборвали посередине и запустили снова. Он не знает, что уже отвёз.`;
        const never = wanted.filter((number) => !kitchen.some((row) => row.order === number));
        if (never.length > 0) {
          const [aside] = await sql`select count(*) from jobs where failed_at is not null and done_at is null and order_id = any(string_to_array(${never.join(",")}, ',')::bigint[])`;
          return `До кухни не доехали заказы ${list(never)}.${aside.count > 0 ? " Они по-прежнему отложены. Научить courier читать такие задания — задание 2." : ""}`;
        }
        const wishes = fresh.filter((number, i) => NEW_FORMAT(kitchen.find((row) => row.order === number).wish) !== `пожелание ${i + 1}`);
        if (wishes.length > 0) return `Заказы доехали по одному разу, но без пожеланий: ${list(wishes)}.`;
        const [open] = await sql`select count(*) from jobs where order_id = any(string_to_array(${wanted.join(",")}, ',')::bigint[]) and done_at is null`;
        if (open.count > 0) return `Кухня получила всё, и по одному разу. Но в базе эти задания всё ещё не отмечены доставленными, таких ${open.count}.`;
        return null;
      }),
      wrong: [
        { name: "вернули в очередь вообще все задания", why: /доставлены давно/, edit: `redeliver.mjs
-import { ask } from "./lib/http.mjs";

-const jobs = await sql\`
-  select jobs.id, ticket, orders.id as order, customer, day::text
-  from jobs join orders on orders.id = jobs.order_id
-  where failed_at is not null order by jobs.id\`;
+await sql\`update jobs set failed_at = null, done_at = null\`;

-for (const { id, ticket, ...address } of jobs) {
-  const [room, dish, ...wish] = ticket.split("\\n");
-  const { status } = await ask("http://kitchen:8080/breakfasts", { method: "POST", body: { ...address, room, dish, wish: wish.join("\\n") } });
-  console.log(\`Заказ \${address.order}: \${status === 201 ? "отвезли" : "не взяли"}\`);
-}` },
        { name: "везут сами, отмечают в самом конце", why: /больше одного раза/, edit: `redeliver.mjs
-process.exit();
+await sql\`update jobs set done_at = now() where failed_at is not null\`;
+process.exit();` },
        { name: "везут сами, отмечают после каждого", why: /больше одного раза/, edit: `redeliver.mjs
-  console.log(\`Заказ \${address.order}: \${status === 201 ? "отвезли" : "не взяли"}\`);
+  if (status === 201) await sql\`update jobs set done_at = now(), failed_at = null where id = \${id}\`;` },
        { name: "отмечают до того, как отвезли", why: /не доехали/, edit: `redeliver.mjs
-for (const { id, ticket, ...address } of jobs) {
+await sql\`update jobs set done_at = now(), failed_at = null where failed_at is not null\`;
+for (const { id, ticket, ...address } of jobs) {` },
      ],
      right: [
        { name: "возвращают в очередь по одному", edit: `redeliver.mjs
-  const [room, dish, ...wish] = ticket.split("\\n");
-  const { status } = await ask("http://kitchen:8080/breakfasts", { method: "POST", body: { ...address, room, dish, wish: wish.join("\\n") } });
-  console.log(\`Заказ \${address.order}: \${status === 201 ? "отвезли" : "не взяли"}\`);
+  await sql\`update jobs set failed_at = null where id = \${id}\`;` },
      ],
    },
  ],
};
