import { addDays, answer, bookingRow, money, newBooking, ok, putBookings, trip } from "../../cli/design.mjs";
import { readFiles, SRC } from "../../cli/code.mjs";
import { compile } from "../../app/compile.mjs";
import { query, whileLocked, withDb } from "../../cli/db.mjs";
import { get, keeper, neighbors, post, setNeighbor } from "../../cli/http.mjs";
import { until } from "../../cli/measure.mjs";
import { swap } from "../swap.mjs";
import { mkdtempSync, writeFileSync } from "node:fs";
import pg from "pg";

const KLYUCH = { id: 1, name: "Ключ", of: "«Ключа»", mail: "hello@klyuch.example", host: "klyuch.localhost", flats: 36, flat: 7, spare: 8, owner: 2 };
const GAVAN = { id: 2, name: "Гавань", of: "«Гавани»", mail: "hello@gavan.example", host: "gavan.localhost", flats: 24, flat: 40, spare: 41, owner: 7 };
const SITES = [KLYUCH, GAVAN];
const other = (site) => (site === KLYUCH ? GAVAN : KLYUCH);
/** Запрос приходит на сайт этого заказчика: имя сайта браузер присылает в заголовке Host. */
const at = (site, more) => ({ timeout: 8000, ...more, headers: { host: site.host ?? site, ...more?.headers } });
const on = (site) => `на сайте ${site.of}`;

const ownSign = (site, { status, body }) => status === 200 && body?.name === site.name && body.flats === site.flats;
const saySign = (reply) => (reply.status === 200 ? `вывеска «${reply.body?.name}», квартир ${reply.body?.flats}` : answer(reply));

/** count запросов сразу, и все застают базу занятой: пока один ждёт, приходят остальные. Каждый держит своё соединение с базой. */
const together = (count, siteOf) =>
  whileLocked("flats", async (unlock) => {
    const asked = Array.from({ length: count }, (_, n) => [siteOf(n), get("/about", at(siteOf(n)))]);
    await until(async () => (await query("SELECT count(*)::integer AS count FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"))[0].count >= count, 2000);
    await unlock();
    return Promise.all(asked.map(async ([site, reply]) => [site, await reply]));
  });

/** Весь путь брони на своём сайте. Замечание, если что-то перестало работать. */
async function ownWay(site, flat = site.flat, checkIn = "2032-04-05") {
  const made = await post("/bookings", newBooking(flat, trip(checkIn, 4)), at(site));
  if (!ok(made)) return `  Гость не смог забронировать квартиру ${flat} ${on(site)}: ${answer(made)}.`;
  const { id } = made.body;
  const row = await bookingRow(id);
  if (row.tenant_id !== site.id) return `  Бронь оформили ${on(site)}, а в базе она записана на заказчика ${row.tenant_id}. У ${site.of} номер ${site.id}.`;
  const steps = [
    ["Бронь", () => get(`/bookings/${id}`, at(site))],
    ["Чек", () => get(`/bookings/${id}/receipt`, at(site))],
    ["Перенос", () => post(`/bookings/${id}/move`, trip(addDays(checkIn, 7), 3), at(site))],
    ["Отмена", () => post(`/bookings/${id}/cancel`, {}, at(site))],
  ];
  for (const [what, go] of steps) {
    const reply = await go();
    if (!ok(reply)) return `  ${what}: своя бронь, свой сайт, а сервер ${on(site)} отвечает ${answer(reply)}.`;
  }
  return null;
}

/** Адреса сервера ученика — из пометок в его же коде: проверим и те, что он добавил сам. */
function pages() {
  const found = [];
  for (const [name, text] of Object.entries(readFiles(SRC))) {
    if (!name.endsWith(".ts")) continue;
    const base = /@Controller\((?:'([^']*)')?\)/.exec(text);
    if (!base) continue;
    for (const [, path = ""] of text.matchAll(/@Get\((?:'([^']*)')?\)/g)) found.push(`/${[base[1], path].filter(Boolean).join("/")}`);
  }
  return found;
}

/** База глазами сервера: та же роль, что у него. */
async function asServer(role, work) {
  const db = new pg.Client({ user: role, database: (await query("SELECT current_database() AS name"))[0].name, application_name: "lab" });
  await db.connect();
  try {
    return await work(db);
  } finally {
    await db.end();
  }
}

/**
 * Снаружи забытое условие видно только в find и lock: остальные запросы прикрыты соседями. Поэтому методы таблицы ученика зовём ещё и напрямую — от имени одного заказчика, а номера даём
 * другого. Возвращает строки о тех, кто чужое увидел или изменил.
 */
async function leaks(site, alien) {
  const root = mkdtempSync("/tmp/table-");
  writeFileSync(`${root}/package.json`, '{ "type": "module" }');
  compile(SRC, root);
  const { BookingsTable } = await import(`${root}/bookings/bookings.table.js`);
  const [id] = await putBookings(alien.flat, "2032-08-02", 1);
  const dates = trip("2032-08-02", 2);
  const later = trip("2032-08-10", 2);
  const calls = [
    ["find", [id], (row) => row && "вернул чужую бронь"],
    ["lock", [id], (row) => row && "вернул и запер чужую бронь"],
    ["isFree", [alien.flat, dates], (free) => free === false && "посмотрел в чужие брони и ответил, что даты заняты"],
    ["upcoming", [alien.flat, "2032-01-01"], (rows) => rows?.length > 0 && `вернул чужих броней: ${rows.length}`],
    ["trips", [[id]], (found) => found?.size > 0 && "вернул даты чужой поездки"],
    ["setTrip", [id, later, 1], (_, row) => row.check_in !== dates.checkIn && "перенёс чужую бронь"],
    ["setCancelled", [id], (_, row) => row.status === "cancelled" && "отменил чужую бронь"],
  ];
  return withDb(async (db) => {
    const found = [];
    for (const [name, args, look] of calls) {
      await db.query("BEGIN");
      try {
        const result = await new BookingsTable(db, site.id)[name](...args);
        found.push([name, look(result, (await db.query("SELECT * FROM bookings WHERE id = $1", [id])).rows[0])]);
      } catch {
        // Метод вправе и отказать ошибкой: чужого он тогда не отдал. Работает ли он со своим, проверено снаружи.
      } finally {
        await db.query("ROLLBACK");
      }
    }
    return found.filter(([, what]) => what).map(([name, what]) => `    ${name} — ${what}`);
  });
}

const PROTECTED = ["hosts", "flats", "bookings", "money_entries", "extras", "request_keys"];

export default {
  title: "Чужой в системе",
  tasks: [
    {
      file: "context.ts",
      async probe() {
        for (const site of SITES) {
          const alone = await get("/about", at(site));
          if (!ownSign(site, alone)) return [`  Открыли /about ${on(site)}. Должна быть вывеска «${site.name}» и квартир ${site.flats}, а пришло: ${saySign(alone)}.`];
        }
        const unknown = await get("/about", at("neznakomy.localhost"));
        if (unknown.status !== 404) return [`  Запрос пришёл на сайт neznakomy.localhost. Такого заказчика у нас нет, а сервер отвечает: ${saySign(unknown)}. Должно быть 404.`];

        for (const site of SITES) {
          const alien = other(site);
          const asked = await get(`/about?tenantId=${alien.id}`, at(site));
          if (!ownSign(site, asked)) return [`  Гость ${on(site)} дописал в адрес ?tenantId=${alien.id}, и ответ изменился: ${saySign(asked)}. Верить можно только имени сайта.`];
          const posed = await get("/about", at(site, { headers: { "x-forwarded-host": alien.host, "x-tenant": `${alien.id}`, origin: `http://${alien.host}`, referer: `http://${alien.host}/` } }));
          if (!ownSign(site, posed)) return [`  Гость ${on(site)} прислал в запросе лишние заголовки, например X-Forwarded-Host с именем чужого сайта. Ответ изменился: ${saySign(posed)}. Дописать такой заголовок может кто угодно, а сервер стоит без посредника и верить им не должен.`];
          const made = await post("/bookings", newBooking(site.flat, trip("2032-04-05", 2), { tenantId: alien.id }), at(site));
          if (!ok(made)) return [`  Гость бронирует ${on(site)} свою квартиру ${site.flat}, а в теле запроса лишнее поле tenantId: ${alien.id}. Сервер поверил полю и ответил ${answer(made)}. Верить можно только имени сайта.`];
        }

        const mixed = await together(8, (n) => SITES[n % 2]);
        const crowd = await Promise.all(Array.from({ length: 40 }, async (_, n) => [SITES[(n * 7) % 3 % 2], await get("/about", at(SITES[(n * 7) % 3 % 2]))]));
        for (const [what, replies] of [["8 запросов", mixed], ["40 запросов", crowd]]) {
          const wrong = replies.filter(([site, reply]) => !ownSign(site, reply));
          if (wrong.length > 0) {
            const [site, reply] = wrong[0];
            return [`  По одному запросы проходят верно. А когда двое заказчиков пришли вперемешку, ${what} сразу, ошибок ${wrong.length}. Например, ${on(site)} пришло: ${saySign(reply)}.`];
          }
        }
        return [];
      },
      right: [
        // Имя сайта — прямо из заголовка.
        swap(["byHost(request.hostname)", "byHost(`${request.headers.host}`.split(':')[0])"]),
      ],
      wrong: [
        // Сайт узнаёт верно, а несёт по-прежнему в общей переменной.
        (solution) => `let context: Context | undefined;\n\nexport function runWith<T>(next: Context, work: () => T): T {\n  context = next;\n  return work();\n}\n\nexport function current(): Context {\n  if (!context) throw new Error('Нет контекста запроса');\n  return context;\n}\n\n${solution.slice(solution.indexOf("// tenants/enter.ts"))}`,
        // Контекст верный, а заказчика по-прежнему называет сам гость.
        swap(["  const tenant = await withoutTenant((tx) =>\n    new TenantsTable(tx).byHost(request.hostname));", "  const id = Number(request.query.tenantId ?? request.body?.tenantId ?? 1);\n  const tenant = await withoutTenant((tx) => new TenantsTable(tx).byId(id));"]),
        // Имя сайта — только если номера не прислали.
        swap(["  const tenant = await withoutTenant((tx) =>\n    new TenantsTable(tx).byHost(request.hostname));", "  const id = Number(request.query.tenantId ?? request.body?.tenantId ?? 0);\n  const tenant = await withoutTenant((tx) =>\n    id ? new TenantsTable(tx).byId(id) : new TenantsTable(tx).byHost(request.hostname));"]),
        // Номер из тела запроса всё ещё главный.
        swap(["  const tenant = await withoutTenant((tx) =>\n    new TenantsTable(tx).byHost(request.hostname));", "  const id = request.body?.tenantId;\n  const tenant = await withoutTenant((tx) =>\n    id ? new TenantsTable(tx).byId(id) : new TenantsTable(tx).byHost(request.hostname));"]),
        // Поверил заголовку, который пишет сам гость.
        swap(["byHost(request.hostname)", "byHost(String(request.headers['x-forwarded-host'] ?? request.hostname))"]),
        // Неизвестный сайт — пусть будет «Ключ».
        swap(["new TenantsTable(tx).byHost(request.hostname));", "new TenantsTable(tx).byHost(request.hostname)) ?? await withoutTenant((tx) =>\n    new TenantsTable(tx).byId(1));"]),
      ],
    },
    {
      file: "bookings/bookings.table.ts",
      async probe() {
        for (const site of SITES) {
          const alien = other(site);
          const [id] = await putBookings(alien.flat, "2032-03-01", 1);
          const before = JSON.stringify([await bookingRow(id), await money(id)]);
          const dates = trip("2032-05-10", 3);
          const doors = [
            ["GET", `/bookings/${id}`], ["GET", `/bookings/${id}/receipt`], ["GET", `/flats/${alien.flat}`],
            ["GET", `/flats/${alien.flat}/price?checkIn=${dates.checkIn}&checkOut=${dates.checkOut}`],
            ["POST", `/bookings/${id}/move`, dates], ["POST", `/bookings/${id}/cancel`, {}], ["POST", "/bookings", newBooking(alien.flat, dates)],
          ];
          const open = [];
          for (const [method, path, body] of doors) {
            const reply = method === "GET" ? await get(path, at(site)) : await post(path, body, at(site));
            if (reply.status !== 404) open.push(`    ${method} ${path} — ${ok(reply) ? JSON.stringify(reply.body).slice(0, 90) : answer(reply)}`);
          }
          const closed = await post(`/flats/${alien.flat}/close`, {}, at(site));
          if (ok(closed) && closed.body?.cancelled > 0) open.push(`    POST /flats/${alien.flat}/close — отменил чужих броней: ${closed.body.cancelled}`);
          const statement = await get(`/hosts/${alien.owner}/statement`, at(site));
          if (ok(statement) && statement.body.length > 0) open.push(`    GET /hosts/${alien.owner}/statement — строк в чужой выписке: ${statement.body.length}`);
          if (JSON.stringify([await bookingRow(id), await money(id)]) !== before) open.push(`    после этого чужая бронь ${id} в базе изменилась`);
          // Номер 40 чужой для «Ключа» и как квартира, и как бронь, номер 7 — для «Гавани».
          for (const page of pages().filter((path) => path.includes(":") && !path.startsWith("/hosts"))) {
            const path = page.replace(/:\w+/g, alien.flat);
            const reply = await get(`${path}?checkIn=${dates.checkIn}&checkOut=${dates.checkOut}`, at(site));
            const empty = Array.isArray(reply.body) && reply.body.length === 0;
            if (ok(reply) && !empty && !open.some((line) => line.includes(page.split(":")[0]))) open.push(`    GET ${path} — ${JSON.stringify(reply.body).slice(0, 90)}`);
          }
          if (open.length > 0) return [`  Гость ${on(site)} подставляет номера ${alien.of}. Должно быть 404, а сервер отвечает:\n${open.join("\n")}`];
        }
        for (const site of SITES) {
          const broken = await ownWay(site);
          if (broken) return [`  Чужое закрыто, но сломалось своё.\n${broken}`];
          const count = (await query("SELECT count(*)::integer AS count FROM bookings WHERE flat_id = $1 AND check_in > '2031-11-24' AND status <> 'cancelled'", [site.spare]))[0].count;
          const closed = await post(`/flats/${site.spare}/close`, {}, at(site, { timeout: 20_000 }));
          if (closed.body?.cancelled !== count) return [`  Чужое закрыто, но сломалось своё. Хозяин закрыл квартиру ${site.spare} ${on(site)}, будущих броней у неё ${count}, а отменилось: ${ok(closed) ? closed.body.cancelled : answer(closed)}.`];
          const lines = await get(`/hosts/${site.owner}/statement`, at(site));
          if (!ok(lines) || lines.body.length === 0 || lines.body.some((line) => !line.checkIn)) return [`  Чужое закрыто, но сломалось своё. В выписке хозяина ${site.owner} ${on(site)} нет строк или дат поездок.`];
        }
        const inside = await leaks(KLYUCH, GAVAN);
        if (inside.length > 0) return [`  Снаружи чужого уже не видно, но держится это не на всех запросах. Проверка создала вашу таблицу от имени «Ключа» и позвала её методы сама, с номерами «Гавани»:\n${inside.join("\n")}`];
        return [];
      },
      right: [
        // Условие одно на все запросы, а не семь одинаковых.
        (solution) => solution.replaceAll(/AND tenant_id = \$\d/g, "AND ${this.mine()}").replaceAll(/, this\.tenant\b/g, "") + "\n\nprivate mine() {\n  return `tenant_id = ${Number(this.tenant)}`;\n}",
      ],
      wrong: [
        // Забыт один запрос.
        swap(["WHERE id = $1 AND tenant_id = $2`,\n    [id, this.tenant],", "WHERE id = $1`,\n    [id],"]),
        // Забыт запрос, который запирает: через него идут перенос и отмена.
        swap(["WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,\n    [id, this.tenant],", "WHERE id = $1 FOR UPDATE`,\n    [id],"]),
        // Забытое условие, которого снаружи не заметить.
        swap(["\n       AND tenant_id = $5`,\n    [flatId, exceptId, trip.checkIn, trip.checkOut, this.tenant]", "`,\n    [flatId, exceptId, trip.checkIn, trip.checkOut]"]),
        swap(["\n       AND tenant_id = $3", ""], ["[flatId, today, this.tenant]", "[flatId, today]"]),
        swap(["ANY($1) AND tenant_id = $2", "ANY($1)"], ["[ids, this.tenant]", "[ids]"]),
        swap(["WHERE id = $1 AND tenant_id = $5", "WHERE id = $1"], ["price, this.tenant]", "price]"]),
        swap(["SET status = 'cancelled'\n     WHERE id = $1 AND tenant_id = $2`,\n    [id, this.tenant]", "SET status = 'cancelled'\n     WHERE id = $1`,\n    [id]"]),
        // Чужого не видно, потому что не видно ничего.
        swap(["WHERE id = $1 AND tenant_id = $2`", "WHERE id = $1 AND tenant_id = $2 AND false`"]),
        // Закрыто от «Гавани», а «Гавань» — открыта: условие написали про одного заказчика.
        (solution) => solution.replaceAll("this.tenant", "1"),
        // Отмена проходит, а бронь остаётся.
        swap(["WHERE flat_id = $1 AND check_in > $2 AND status <> 'cancelled'\n       AND tenant_id = $3", "WHERE flat_id = $1 AND check_in > $2 AND status <> 'cancelled'\n       AND tenant_id <> $3"]),
      ],
    },
    {
      file: "db/protect.ts",
      async probe() {
        for (const site of SITES) {
          const broken = await ownWay(site);
          if (broken) return [broken];
        }
        const roles = (await query("SELECT DISTINCT usename AS role FROM pg_stat_activity WHERE datname = current_database() AND application_name <> 'lab' AND backend_type = 'client backend'")).map(({ role }) => role);
        // Пустые таблицы ничего не покажут: кладём в них по строке каждого заказчика.
        for (const site of SITES) {
          await query("INSERT INTO extras (tenant_id, booking_id, kind, day, price) VALUES ($1, $2, 'cleaning', '2032-04-05', 1500)", [site.id, site.flat]);
          await query("INSERT INTO request_keys (tenant_id, key, request) VALUES ($1, 'lab', '{}')", [site.id]);
        }
        for (const role of roles) {
          const who = `  Проверка вошла в базу под той же ролью, что и ваш сервер, — ${role}`;
          for (const site of SITES) {
            const alien = other(site);
            for (const table of PROTECTED) {
              const seen = await asServer(role, async (db) => {
                await db.query("BEGIN");
                await db.query("SELECT set_config('app.tenant', $1, true)", [`${site.id}`]);
                return (await db.query(`SELECT tenant_id AS id, count(*)::integer AS count FROM ${table} GROUP BY tenant_id`)).rows;
              });
              const strange = seen.find(({ id }) => id !== site.id);
              if (strange) return [`${who}, — и назвалась заказчиком «${site.name}». Запрос SELECT * FROM ${table} без всякого условия отдал строки ${alien.of}: ${strange.count}.`];
              if (seen.length === 0) return [`${who}, — и назвалась заказчиком «${site.name}». Из таблицы ${table} не видно ничего, даже своего.`];

              const moved = await asServer(role, async (db) => {
                await db.query("BEGIN");
                await db.query("SELECT set_config('app.tenant', $1, true)", [`${site.id}`]);
                return db.query(`UPDATE ${table} SET tenant_id = $1`, [alien.id]).then(({ rowCount }) => rowCount, () => 0);
              });
              if (moved > 0) return [`${who}, — и назвалась заказчиком «${site.name}». Чужие строки в ${table} прочитать нельзя, а записать можно: UPDATE отдал свои строки заказчику «${alien.name}».`];
            }
            const added = await asServer(role, async (db) => {
              await db.query("BEGIN");
              await db.query("SELECT set_config('app.tenant', $1, true)", [`${site.id}`]);
              return db.query("INSERT INTO hosts (tenant_id, name) VALUES ($1, 'Чужой хозяин')", [alien.id]).then(() => true, () => false);
            });
            if (added) return [`${who}, — и назвалась заказчиком «${site.name}». Чужие строки прочитать нельзя, а добавить можно: в hosts появился новый хозяин ${alien.of}.`];
          }
          for (const table of PROTECTED) {
            const all = await asServer(role, (db) => db.query(`SELECT count(*)::integer AS count FROM ${table}`).then(({ rows }) => rows[0].count, () => 0));
            if (all > 0) return [`${who}, — и никем не назвалась. Запрос к ${table} не должен отдать ничего, лучше всего — упасть, а он отдал все строки: ${all}.`];
          }
        }
        // Что помнит соединение, видно только из него самого: записываем это, когда фоновая работа отмечает задание.
        await query("CREATE TABLE lab_seen (tenant text)");
        await query("CREATE FUNCTION lab_see() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN INSERT INTO lab_seen VALUES (current_setting('app.tenant', true)); RETURN NEW; END $$");
        await query("CREATE TRIGGER lab_see BEFORE UPDATE ON jobs FOR EACH ROW EXECUTE FUNCTION lab_see()");
        // Соединений десять, и «Гавань» побывала в каждом.
        await together(10, () => GAVAN);
        for (let n = 0; n < 6; n += 1) await post("/bookings", newBooking(GAVAN.spare, trip(addDays("2032-06-01", n * 3), 2)), at(GAVAN));
        await until(async () => (await query("SELECT count(*)::integer AS count FROM lab_seen"))[0].count >= 6, 8000);
        const [kept] = await query("SELECT tenant FROM lab_seen WHERE tenant <> ''");
        if (kept) return [`  Запрос «Гавани» закончился, а соединение с базой так и помнит номер ${kept.tenant}. Следующий, кто возьмёт это соединение и забудет назваться, молча увидит её строки.`];
        return [];
      },
      right: [
        // Роль прежняя, но правило велено соблюдать и владельцу.
        swap(["ENABLE ROW LEVEL SECURITY;", "ENABLE ROW LEVEL SECURITY;\n  ALTER TABLE ${table} FORCE ROW LEVEL SECURITY;"], ["user: 'klyuch_app'", "user: 'klyuch_owner'"]),
        // Настройка — командой SET LOCAL, а без заказчика база отдаёт пустоту.
        swap(["current_setting('app.tenant')::integer", "nullif(current_setting('app.tenant', true), '')::integer"],
          ["\"SELECT set_config('app.tenant', $1, true)\", [\n      current().tenant.id,\n    ]", "`SET LOCAL app.tenant = '${current().tenant.id}'`"]),
      ],
      wrong: [
        // Правило есть, а сервер ходит под владельцем.
        swap(["user: 'klyuch_app'", "user: 'klyuch_owner'"]),
        // Настройка на всё соединение.
        swap(["$1, true)", "$1, false)"]),
        // Читать нельзя, писать можно.
        swap(["USING (tenant_id = current_setting('app.tenant')::integer)", "USING (tenant_id = current_setting('app.tenant')::integer)\n    WITH CHECK (true)"]),
        // Правило только на чтение: бронь не записать вовсе.
        swap(["ON ${table}\n    USING", "ON ${table} FOR SELECT\n    USING"]),
        // Закрыты только брони.
        swap(["=> `\n", "=> table !== 'bookings' ? '' : `\n"]),
        // Заказчика не назвали — значит, можно всё.
        swap(["USING (tenant_id = current_setting('app.tenant')::integer)", "USING (coalesce(current_setting('app.tenant', true), '') = '' OR tenant_id::text = current_setting('app.tenant', true))"]),
        // Правило написано, а включить его забыли.
        swap(["  ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;\n", ""]),
      ],
    },
    {
      file: "jobs/jobs.table.ts",
      async probe() {
        const letters = async () => (await neighbors("state")).letters;
        // Почта лежит, пока люди бронируют: письма уйдут позже, когда последним на сервер зайдёт совсем другой гость.
        await setNeighbor("mail", { mode: "отказывает" });
        const wanted = [];
        for (let n = 0; n < 6; n += 1) {
          const site = SITES[n % 2];
          const booking = newBooking(site.spare, trip(addDays("2032-04-05", n * 3), 2));
          const made = await post("/bookings", booking, at(site));
          if (!ok(made)) return [`  Гость не смог забронировать квартиру ${on(site)}: ${answer(made)}.`];
          wanted.push([site, booking.guestEmail]);
        }
        await get("/about", at(KLYUCH));
        await setNeighbor("mail", { mode: "отвечает" });
        const came = await until(async () => {
          const sent = await letters();
          return wanted.every(([, to]) => sent.some((letter) => letter.to === to));
        }, 15_000, 200);
        const sent = await letters();
        if (!came) return [`  Почта полежала и снова работает. За 15 секунд должно было уйти 6 писем о бронях, ушло ${wanted.filter(([, to]) => sent.some((letter) => letter.to === to)).length}.`];
        for (const [site, to] of wanted) {
          const { from } = sent.find((letter) => letter.to === to);
          if (!`${from}`.includes(site.name) || !`${from}`.includes(site.mail)) return [`  Гость забронировал ${on(site)}, а письмо ему пришло от «${from}». Должно быть «${site.name} <${site.mail}>».`];
        }

        // tries −1: исполнитель возьмёт это задание первым, и если он на нём застрянет, это будет видно.
        const { journal } = await keeper("GET /state");
        await query("INSERT INTO jobs (id, tenant_id, kind, tries, payload) VALUES (777001, NULL, 'mail', -1, '{\"to\": \"nobody@example.com\", \"text\": \"Чьё это письмо\"}')");
        const next = newBooking(GAVAN.spare, trip("2032-06-01", 2));
        await post("/bookings", next, at(GAVAN));
        const gone = await until(async () => (await letters()).some(({ to }) => to === next.guestEmail), 8000, 200);
        const said = await until(async () => (await keeper(`GET /journal?from=${journal}`)).some((line) => line.includes("777001")), 3000);
        const orphan = (await letters()).find(({ to }) => to === "nobody@example.com");
        if (orphan) return [`  В таблицу попало задание, у которого заказчик не указан. Письмо по нему ушло от «${orphan.from}». Чьё оно, неизвестно, поэтому уйти оно не должно ни от кого.`];
        if (!gone) return ["  В таблицу попало задание без заказчика, и после него перестали уходить остальные письма."];
        if (!said) return ["  Задание 777001 без заказчика не ушло, и это верно. Но в журнале сервера о нём ни слова: никто не узнает, что письмо потерялось."];
        if ((await query("SELECT done FROM jobs WHERE id = 777001"))[0]?.done !== false) return ["  Задание 777001 без заказчика никуда не ушло, но в таблице оно помечено сделанным. Письмо не отправлено, и вернуться к нему уже никто не сможет."];
        return [];
      },
      right: [
        // Почте заказчика передали параметром.
        swap(["import { current } from '../context.ts';\n\nasync send(letter: Letter) {\n  const { name, mailFrom } = current().tenant;", "import type { Tenant } from '../context.ts';\n\nasync send(letter: Letter, { name, mailFrom }: Tenant) {"],
          ["await runWith({ tenant }, () => this.mail.send(job.payload));", "await this.mail.send(job.payload, tenant);"]),
      ],
      wrong: [
        // Нет заказчика — пусть будет первый.
        swap(["byId(job.tenantId)", "byId(job.tenantId ?? 1)"]),
        // В задание заказчика не записали.
        swap(["[current().tenant.id, kind, payload]", "[null, kind, payload]"]),
        // Отправитель — тот, кто заходил последним.
        swap(["export interface Job {", "export const last = { tenant: null as any };\n\nexport interface Job {"],
          ["export async function addJob(tx: Tx, kind: 'mail', payload: Letter) {\n", "export async function addJob(tx: Tx, kind: 'mail', payload: Letter) {\n  last.tenant = current().tenant;\n"],
          ["import { finishJob, takeJob, type Job }", "import { finishJob, last, takeJob, type Job }"],
          ["  const tenant = await new TenantsTable(tx).byId(job.tenantId);\n", "  const { tenant } = last;\n"]),
        // Непонятное задание молча пометили сделанным.
        swap(["if (!tenant) throw new Error('не сказано, от чьего имени');", "if (!tenant) return;"]),
        // Написал в журнал, но пометил сделанным.
        swap(["if (!tenant) throw new Error('не сказано, от чьего имени');", "if (!tenant) return console.warn(`Задание ${job.id}: не сказано, от чьего имени`);"]),
        // Пожаловался в журнал и бросил ошибку раньше времени: транзакция отменилась, и задание снова первое.
        swap(["    if (!job) return false;\n", "    if (!job) return false;\n    if (!job.tenantId) {\n      console.warn(`Задание ${job.id} без заказчика`);\n      throw new Error('нет заказчика');\n    }\n"]),
        // Из-за него встала вся очередь.
        swap(["    if (!job) return false;\n", "    if (!job) return false;\n    if (!job.tenantId) throw new Error(`Задание ${job.id} без заказчика`);\n"]),
      ],
    },
  ],
};
