import { breakfasts, crowd, door, logs, order, sleep, sql, trace, until, visit } from "../../cli/world.mjs";

const WHO = { shop: "витрина (shop)", orders: "orders", courier: "courier", kitchen: "кухня" };
const arrived = (numbers) => until(async () => { const taken = await breakfasts(); return numbers.every((number) => taken.some((row) => row.order === number)); }, 8000);
/** Задания прежних попыток не должны мешать этой. */
const clear = () => sql`update jobs set done_at = now() where done_at is null`;

const INSERT = "-    await sql`insert into jobs (order_id) values (${order.id})`;";
const SELECT = `-      select jobs.id, orders.id as order, customer, room, dish, day::text
+      select jobs.id, jobs.traceparent, orders.id as order, customer, room, dish, day::text

-    const { id, ...breakfast } = job;
-    const span = startSpan("отвезти на кухню");
+    const { id, traceparent, ...breakfast } = job;
`;
const ADDRESSES = `-// Кухня переехала с порта 8081 на 8080. Старый адрес пока оставили, вдруг вернётся.
-const KITCHENS = ["http://kitchen:8081", "http://kitchen:8080"];`;
const LOG_LINES = [
  ["lib/http.mjs", "      log.error(answer.error ?? `ответ ${answer.status}`, { where: found.route, stack: answer.stack });", "stack: answer.stack }"],
  ["orders.mjs", '  log.info("заказ записан", { customer, order: id });', "order: id }"],
  ["courier.mjs", '      log.info("кухня взяла заказ", { customer: job.customer, order: job.order });', "order: job.order }"],
  ["courier.mjs", '      log.error("кухня не взяла заказ", { customer: job.customer, order: job.order, error: error ?? status });', "error ?? status }"],
];
/** Правка строк журнала: в каждую из выбранных дописано поле. */
const logWith = (field, chosen = [0, 1, 2, 3]) => chosen.map((i) => LOG_LINES[i]).map(([file, line, end]) => `${file}\n-${line}\n+${line.replace(end, `${end.slice(0, -2)}, ${field} }`)}`).join("\n\n");
const policy = (...lines) => `traces.yaml
         type: probabilistic
         probabilistic:
-          sampling_percentage: 100
${lines.join("\n")}`;

export default {
  title: "Трассы и номер запроса",
  ready: "Закажите завтрак: http://localhost:54820/topol/. Трассы — http://localhost:54822.",
  tasks: [
    {
      note: "Заказываю завтраки и засекаю время…",
      async probe() {
        const times = [];
        for (let i = 0; i < 5; i += 1) {
          const answer = await order("topol");
          if (!answer.number) return `Заказ не принят: ответ ${answer.status} через ${answer.ms} мс.`;
          times.push(answer.ms);
        }
        const usual = times.sort((a, b) => a - b)[2];
        if (usual >= 300) return `Гость нажал кнопку и ждал ${(usual / 1000).toFixed(1).replace(".", ",")} с. Нужно меньше 0,3 с. Куда ушло время, видно в трассе этого заказа.`;
        await door("kitchen", "/slow", 400);
        const patient = await order("gavan");
        await door("kitchen", "/slow", 40);
        if (!patient.number) return `Заказ оформляется за ${usual} мс. Но сегодня кухня отвечала не за 0,04 с, а за 0,4, и заказ не приняли: ответ ${patient.status}. Такая кухня занята, а не сломана.`;
        await door("kitchen", "/blink", 1);
        const second = await order("mayak");
        if (!second.number) return `Заказ оформляется за ${usual} мс. Но кухня один раз ответила ошибкой, на следующий вопрос ответила бы как обычно, — а гость уже получил отказ: ответ ${second.status}.`;
        return null;
      },
      wrong: [
        { name: "убрали повтор совсем", why: /один раз ответила ошибкой/, edit: `orders.mjs
${ADDRESSES}
+const KITCHENS = ["http://kitchen:8080"];

-    for (let attempt = 1; attempt <= 2; attempt += 1) {
+    for (let attempt = 1; attempt <= 1; attempt += 1) {` },
        { name: "ждут десять миллисекунд", why: /не принят/, edit: `orders.mjs
-      const { status, json } = await ask(\`\${address}\${path}\`, { span });
+      const { status, json } = await ask(\`\${address}\${path}\`, { span, wait: 10 });` },
        { name: "ждут сто миллисекунд, старый адрес на месте", why: /занята, а не сломана/, edit: `orders.mjs
-      const { status, json } = await ask(\`\${address}\${path}\`, { span });
+      const { status, json } = await ask(\`\${address}\${path}\`, { span, wait: 100 });` },
        { name: "на старый адрес стучатся один раз", why: /ждал 1,/, edit: `orders.mjs
-    for (let attempt = 1; attempt <= 2; attempt += 1) {
+    for (let attempt = address.endsWith("8081") ? 2 : 1; attempt <= 2; attempt += 1) {` },
      ],
      right: [
        { name: "сначала новый адрес, потом старый", edit: `orders.mjs
-const KITCHENS = ["http://kitchen:8081", "http://kitchen:8080"];
+const KITCHENS = ["http://kitchen:8080", "http://kitchen:8081"];` },
      ],
    },
    {
      note: "Делаю шесть заказов сразу и ищу трассу каждого…",
      async probe() {
        await clear();
        // Кухня берёт каждый завтрак со второго раза: трассу с ошибкой сохранит любая разумная выборка.
        await door("kitchen", "/refuse", true);
        const made = await Promise.all(["gavan", "topol", "mayak", "gavan", "topol", "mayak"].map((customer) => order(customer)));
        const failed = made.find(({ number }) => !number);
        if (failed) return `Заказ не принят: ответ ${failed.status}.`;
        if (!(await arrived(made.map(({ number }) => number)))) return "Заказы приняты, но до кухни за восемь секунд доехали не все. Загляните в lab log courier.";

        const read = async ({ trace: id }) => (await trace(id)) ?? [];
        const whole = (spans) => Object.keys(WHO).every((program) => spans.some((span) => span.program === program));
        await until(async () => (await Promise.all(made.map(read))).every(whole), 6000, 300);
        const found = await Promise.all(made.map(async (answer) => ({ answer, spans: await read(answer) })));
        for (const { answer, spans } of found) {
          const foreign = [...new Set(spans.map((span) => span.order).filter((number) => number && number !== String(answer.number)))];
          if (foreign.length > 0) return `Трассы перемешались: в трассе заказа ${answer.number} кухня получила заказ ${foreign.join(", ")}. Шесть гостей нажали кнопку одновременно.`;
        }
        for (const { answer, spans } of found) {
          if (spans.length === 0) return `Трассы заказа ${answer.number} в Jaeger нет совсем. Одна доставка в ней закончилась ошибкой, такие нужно хранить все.`;
          const missing = Object.keys(WHO).filter((program) => !spans.some((span) => span.program === program));
          // Кухня есть и в первой половине: orders спрашивает у неё места.
          if (missing.length > 0 || !spans.some((span) => span.order)) return `Трасса заказа ${answer.number} обрывается. В ней есть ${Object.keys(WHO).filter((program) => !missing.includes(program)).map((name) => WHO[name]).join(", ")}, а ${missing.includes("courier") ? "поездки courier на кухню" : "завтрака на кухне"} нет: она лежит отдельной трассой.`;
        }
        return null;
      },
      wrong: [
        { name: "номер записали в базу, но не прочли", why: /обрывается/, edit: `orders.mjs
${INSERT}
+    await sql\`insert into jobs (order_id, traceparent) values (\${order.id}, \${span.traceparent})\`;` },
        { name: "номер в общей переменной", why: /перемешались/, edit: `orders.mjs
 async function order({ body, span }) {
+  current = span.traceparent;

-serve({ "POST /orders": order });
+let current;
+serve({ "POST /orders": order });

${INSERT}
+    await sql\`insert into jobs (order_id, traceparent) values (\${order.id}, \${current})\`;

courier.mjs
${SELECT}+    const span = startSpan("отвезти на кухню", traceparent);` },
        { name: "всем заданиям один номер", why: /обрывается|перемешались/, edit: `courier.mjs
-const KITCHEN = "http://kitchen:8080";
+const KITCHEN = "http://kitchen:8080";
+const { traceparent } = startSpan("courier");

-    const span = startSpan("отвезти на кухню");
+    const span = startSpan("отвезти на кухню", traceparent);` },
        { name: "передали только номер, без вида traceparent", why: /обрывается/, edit: `orders.mjs
${INSERT}
+    await sql\`insert into jobs (order_id, traceparent) values (\${order.id}, \${span.traceId})\`;

courier.mjs
${SELECT}+    const span = startSpan("отвезти на кухню", traceparent);` },
      ],
      right: [
        { name: "номер лежит в своём столбце", run: `psql -qc "alter table jobs add column trace text"`, edit: `orders.mjs
${INSERT}
+    await sql\`insert into jobs (order_id, trace) values (\${order.id}, \${span.traceparent})\`;

courier.mjs
${SELECT.replace("jobs.traceparent,", "jobs.trace as traceparent,")}+    const span = startSpan("отвезти на кухню", traceparent);` },
      ],
    },
    {
      note: "Четыреста гостей открывают меню, двоим оно не открывается…",
      async probe() {
        const pages = await crowd(Array(398).fill("/gavan/"));
        const broken = pages.find(({ status }) => status !== 200);
        if (broken) return `Меню «Гавани» не открывается: ответ ${broken.status}.`;
        await door("menu", "/faults", [{ path: "/menu/topol", status: 500 }]);
        const unlucky = await crowd(["/topol/", "/topol/"]);
        await door("menu", "/faults", []);
        const kept = async (answers) => {
          const left = [...answers];
          let count = 0;
          await Promise.all(Array.from({ length: 20 }, async () => { while (left.length > 0) if (await trace(left.pop().trace)) count += 1; }));
          return count;
        };
        await until(async () => (await kept(unlucky)) === 2, 6000, 300);
        // Решение о последних трассах Jaeger принимает не сразу.
        await sleep(1500);
        const errors = await kept(unlucky);
        const usual = await kept(pages);
        if (errors < 2) return `Двоим гостям из четырёхсот меню не открылось. Трасс с ошибкой сохранилось ${errors} из 2, обычных — ${usual} из 398. Завтра «Тополь» пожалуется, а показать будет нечего.`;
        if (usual + errors >= 40) return `Обе трассы с ошибкой на месте. Но всего из четырёхсот сохранилось ${usual + errors}, а нужно меньше сорока.`;
        if (usual === 0) return "Обе трассы с ошибкой на месте, а обычной не сохранилось ни одной. Сравнить медленный или сломанный запрос будет не с чем.";
        return null;
      },
      wrong: [
        { name: "пять из ста вслепую", why: /пожалуется/, edit: policy("+          sampling_percentage: 5") },
        { name: "ошибки добавили, остальное хранят целиком", why: /меньше сорока/, edit: `traces.yaml
+      - name: errors
+        type: status_code
+        status_code:
+          status_codes: [ERROR]
       - name: some` },
        { name: "только ошибки", why: /не с чем/, edit: `traces.yaml
-      - name: some
-        type: probabilistic
-        probabilistic:
-          sampling_percentage: 100
+      - name: errors
+        type: status_code
+        status_code:
+          status_codes: [ERROR]` },
        { name: "ошибка в настройках", why: /Не запускается jaeger/, edit: `traces.yaml
-        type: probabilistic
+        type: probability` },
      ],
      right: [
        { name: "три из ста и ошибки", edit: `traces.yaml
-      - name: some
+      - name: bad
+        type: status_code
+        status_code: { status_codes: [ERROR, UNSET] }
+      - name: some
         type: probabilistic
         probabilistic:
-          sampling_percentage: 100
+          sampling_percentage: 3` },
      ],
    },
    {
      note: "Делаю два заказа, один с ошибкой, и читаю журнал каждой программы…",
      async probe() {
        await clear();
        const since = Date.now();
        await door("kitchen", "/blink", 100);
        const bad = await order("topol");
        await door("kitchen", "/blink", 0);
        await door("kitchen", "/refuse", true);
        const good = await order("gavan");
        if (!good.number) return `Заказ не принят: ответ ${good.status}.`;
        if (!(await arrived([good.number]))) return "Заказ принят, но до кухни за восемь секунд не доехал. Загляните в lab log courier.";

        const wanted = { shop: 1, orders: 2, courier: 2 };
        const read = async (program) => logs(`{program="${program}"}`, since);
        await until(async () => (await Promise.all(Object.entries(wanted).map(async ([program, count]) => (await read(program)).length >= count))).every(Boolean), 5000, 250);
        const ours = new Map([[bad.trace, "с ошибкой"], [good.trace, good.number]]);
        for (const program of Object.keys(wanted)) {
          const rows = await read(program);
          if (rows.length < wanted[program]) return `В журнале ${program} строк об этих заказах стало меньше, чем было: ${rows.length}, а раньше ${wanted[program]}. Строки нужны, дописать к ним нужно только номер.`;
          const silent = rows.find((row) => !row.trace_id);
          if (silent) return `В журнале ${program} есть строка без trace_id: «${silent._msg}».${rows.some((row) => row.trace_id) ? " У других строк этой программы номер есть." : ""}`;
          const lost = rows.find((row) => !ours.has(row.trace_id));
          if (lost && program === "courier") return `В журнале courier у строки «${lost._msg}» стоит trace_id ${lost.trace_id}. Это номер отдельной трассы, не той, что началась с кнопки. Сначала задание 2.`;
          if (lost) return `В журнале ${program} у строки «${lost._msg}» стоит trace_id ${lost.trace_id}. По нему не открывается трасса этого заказа: в Jaeger у неё другой номер.`;
        }
        if (!(await until(async () => (await trace(bad.trace)) && (await trace(good.trace)), 6000, 300))) return "Номер в журнале есть, а трассы с таким номером в Jaeger нет. Оба заказа были с ошибкой, такие трассы нужно хранить все.";
        return null;
      },
      wrong: [
        { name: "новый номер в каждой программе", why: /другой номер/, edit: logWith("trace_id: crypto.randomUUID()") },
        { name: "номер только у ошибок", why: /без trace_id: «заказ записан»/, edit: logWith("trace_id: span.traceId", [0, 3]) },
        { name: "в trace_id весь traceparent", why: /другой номер/, edit: logWith("trace_id: span.traceparent") },
        { name: "забыли courier", why: /курьер|courier/, edit: logWith("trace_id: span.traceId", [0, 1]) },
      ],
      right: [
        { name: "номер кладёт сам журнал", edit: `lib/log.mjs
-const write = (level) => (msg, fields = {}) => console.log(JSON.stringify({ time: new Date().toISOString(), level, msg, ...fields }));
+const write = (level) => (msg, { span, ...fields } = {}) => console.log(JSON.stringify({ time: new Date().toISOString(), level, msg, ...fields, trace_id: span?.traceId }));

${logWith("span")}` },
      ],
    },
  ],
};
