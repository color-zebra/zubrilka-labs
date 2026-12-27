import { runQuery, withDb, WORK_DB } from "../../cli/db.mjs";
import { borrowedConnections, countQueries, leaksEmails, request } from "../../cli/http.mjs";
import { swap } from "../probes.mjs";

const search = (title) => request("GET", `/apartments?title=${encodeURIComponent(title)}`);
/** Ответ базы одним значением JSON: так его удобно сравнить с ответом сервера. */
const askBase = (sql) => withDb(WORK_DB, async (db) => JSON.parse((await runQuery(db, `SELECT COALESCE(json_agg(t), '[]') FROM (${sql}) AS t`)).rows[0][0]));
/** Только нужные поля и в одном порядке: лишние поля в ответе сервера не мешают. */
const pick = (rows, fields) => JSON.stringify(rows.map((row) => fields.map((field) => row?.[field])));
/** Порядок по дню заезда обязателен, а брони с одним днём заезда могут идти в любом порядке. */
const byCheckIn = (rows) => rows.every((row, i) => i === 0 || rows[i - 1]?.check_in <= row?.check_in)
  ? [...rows].sort((a, b) => (a.check_in < b.check_in ? -1 : a.check_in > b.check_in ? 1 : a.id - b.id)) : rows;
/** Брони те же, а порядок может быть любым. */
const sameSet = (mine, expected) => {
  const ids = (rows) => JSON.stringify(rows.map((row) => row?.id).sort((a, b) => a - b));
  return Array.isArray(mine) && ids(mine) === ids(expected);
};
const same = (mine, expected, fields) => Array.isArray(mine) && pick(mine, fields) === pick(expected, fields);

const REPORT = (from, to) => `
  SELECT a.id, a.title, sum(p.amount)::integer AS income
  FROM apartments AS a
  JOIN bookings AS b ON b.apartment_id = a.id
  JOIN payments AS p ON p.booking_id = b.id
  WHERE a.owner_id = 2 AND b.check_in >= '${from}' AND b.check_in < '${to}'
  GROUP BY a.id ORDER BY income DESC, a.id`;

export default {
  title: "Сервер под нагрузкой",
  tasks: [
    {
      kind: "server",
      file: "apartments.ts",
      async probe() {
        if (await leaksEmails()) return ["Через поиск по названию всё ещё можно достать почты гостей."];
        const quote = await search("д'Арк");
        if (quote.status !== 200) return [`На поиск с апострофом сервер отвечает ${quote.status}, а должен — пустым списком.`];
        const { body } = await search("у парка");
        const expected = await askBase("SELECT id, title, price_per_night FROM apartments WHERE title ILIKE '%у парка%' ORDER BY id LIMIT 20");
        return same(body, expected, ["id", "title", "price_per_night"]) ? [] : ["Поиск «у парка» перестал находить те же квартиры, что раньше."];
      },
      wrong: [
        "@Get()\nasync search(@Query('title') title: string) {\n  const { rows } = await pool.query(\n    `SELECT id, title, price_per_night FROM apartments\n     WHERE title ILIKE '%$1%' ORDER BY id LIMIT 20`,\n    [title],\n  );\n  return rows;\n}\n",
        // Убирают только первый апостроф, первые два, два дефиса: запрос по-прежнему склеен из чужого текста.
        swap(["'%' || $1 || '%'", "'%${title.replace(\"'\", \"\")}%'"], ["LIMIT 20`,\n    [title],", "LIMIT 20`,"]),
        swap(["'%' || $1 || '%'", "'%${title.replace(\"'\", \"\").replace(\"'\", \"\")}%'"], ["LIMIT 20`,\n    [title],", "LIMIT 20`,"]),
        swap(["'%' || $1 || '%'", "'%${title.replace(/--/g, \"\")}%'"], ["LIMIT 20`,\n    [title],", "LIMIT 20`,"]),
      ],
      right: [
        "@Get()\nasync search(@Query('title') title: string) {\n  const { rows } = await pool.query(\n    `SELECT id, title, price_per_night FROM apartments\n     WHERE title ILIKE $1 ORDER BY id LIMIT 20`,\n    [`%${title}%`],\n  );\n  return rows;\n}\n",
      ],
    },
    {
      kind: "server",
      file: "owners.ts",
      async probe() {
        for (const [month, from, to] of [["2029-08", "2029-08-01", "2029-09-01"], ["2029-06", "2029-06-01", "2029-07-01"]]) {
          const { response, pages } = await countQueries("GET", `/owners/2/report?month=${month}`);
          if (response.status !== 200) return [`На отчёт за ${month} сервер отвечает ${response.status}. Причина — в журнале: docker compose logs server`];
          if (!same(response.body, await askBase(REPORT(from, to)), ["id", "title", "income"])) return [`Отчёт за ${month} не сходится с базой.`];
          if (pages > 1500) return [`Отчёт верный, но прочитал ${pages} страниц, а хватает 1500.`];
        }
        return [];
      },
      wrong: [
        "@Get(':id/report')\nasync report(@Param('id', ParseIntPipe) id: number, @Query('month') month: string) {\n  const { rows } = await pool.query(\n    `SELECT a.id, a.title, sum(p.amount)::integer AS income\n     FROM apartments AS a\n     JOIN bookings AS b ON b.apartment_id = a.id\n     JOIN payments AS p ON p.booking_id = b.id\n     WHERE a.owner_id = $1 AND b.check_in >= $2::date AND b.check_in < $2::date + 31\n     GROUP BY a.id ORDER BY income DESC, a.id`,\n    [id, `${month}-01`],\n  );\n  return rows;\n}\n",
        swap(["interval '1 month'", "interval '30 days'"]),
      ],
      right: [
        swap([">= $2::date", ">= ($2 || '-01')::date"], ["< $2::date", "< ($2 || '-01')::date"], ["`${month}-01`", "month"]),
      ],
    },
    {
      kind: "server",
      file: "owners.ts",
      async probe() {
        const { response, queries } = await countQueries("GET", "/owners/2/apartments");
        if (response.status !== 200) return [`Кабинет отвечает ${response.status}. Причина — в журнале: docker compose logs server`];
        const apartments = await askBase("SELECT id, title FROM apartments WHERE owner_id = 2 ORDER BY id");
        if (!same(response.body, apartments, ["id", "title"])) return ["В кабинете не те квартиры: у хозяина 2 их пятьдесят, по порядку номеров."];
        const bookings = await askBase(
          `SELECT b.id, b.apartment_id, b.check_in, b.check_out, b.status, g.name AS guest
           FROM bookings AS b JOIN guests AS g ON g.id = b.guest_id JOIN apartments AS a ON a.id = b.apartment_id
           WHERE a.owner_id = 2 AND b.check_in >= '2029-09-10' AND b.status <> 'cancelled' ORDER BY b.check_in, b.id`,
        );
        const problems = [];
        for (const { id, title, bookings: mine } of response.body) {
          const expected = bookings.filter((booking) => booking.apartment_id === id);
          if (!Array.isArray(mine)) problems.push(`У квартиры «${title}» в поле bookings не список. Нет броней — пустой список.`);
          else if (byCheckIn(mine) === mine && sameSet(mine, expected)) problems.push(`Брони квартиры «${title}» те же, но порядок другой: раньше шли от ранней к поздней.`);
          else if (!same(byCheckIn(mine), expected, ["id", "check_in", "check_out", "status"])) problems.push(`У квартиры «${title}» не те брони, что раньше: их ${mine.length}, а в базе ${expected.length}.`);
          else if (!same(byCheckIn(mine), expected, ["guest"])) problems.push(`В бронях квартиры «${title}» нет имени гостя в поле guest.`);
          if (problems.length) return problems;
        }
        return queries > 3 ? [`Ответ верный, но на него ушло запросов: ${queries}. Хватает двух.`] : [];
      },
      wrong: [
        "@Get(':id/apartments')\nasync apartments(@Param('id', ParseIntPipe) id: number) {\n  const { rows: apartments } = await pool.query('SELECT id, title FROM apartments WHERE owner_id = $1 ORDER BY id', [id]);\n  await Promise.all(apartments.map(async (apartment) => {\n    const { rows } = await pool.query(\n      `SELECT b.id, b.check_in, b.check_out, b.status, g.name AS guest FROM bookings b JOIN guests g ON g.id = b.guest_id\n       WHERE b.apartment_id = $1 AND b.check_in >= $2 AND b.status <> 'cancelled' ORDER BY b.check_in`, [apartment.id, TODAY]);\n    apartment.bookings = rows;\n  }));\n  return apartments;\n}\n",
        swap(["ORDER BY b.check_in`", "ORDER BY b.check_in DESC`"]),
        swap(["b.status <> 'cancelled'", "b.status = 'confirmed'"]),
        swap(["g.name AS guest", "g.email AS guest"]),
      ],
      right: [
        swap(["byApartment.get(apartment.id) ?? []", "(byApartment.get(apartment.id) ?? []).map(({ apartment_id, ...booking }) => booking)"]),
      ],
    },
    {
      kind: "server",
      file: "bookings.ts",
      async probe() {
        // У гостя 11451 три брони с одним днём заезда: на нём видно порядок при равных днях.
        for (const guest of [297044, 208205, 11451]) {
          const { response, queries, pages } = await countQueries("GET", `/bookings?guest=${guest}`);
          if (response.status === 404) return ["Адреса GET /bookings пока нет."];
          if (response.status !== 200) return [`GET /bookings?guest=${guest} отвечает ${response.status}. Причина — в журнале: docker compose logs server`];
          const expected = await askBase(
            `SELECT b.id, a.title, b.check_in, b.check_out, b.status,
                    COALESCE((SELECT sum(amount) FROM payments WHERE booking_id = b.id), 0)::integer AS paid
             FROM bookings AS b JOIN apartments AS a ON a.id = b.apartment_id
             WHERE b.guest_id = ${guest} ORDER BY b.check_in DESC, b.id DESC`,
          );
          const { body } = response;
          if (!Array.isArray(body) || body.length !== expected.length) {
            return [`У гостя ${guest} броней ${expected.length}, а в ответе ${Array.isArray(body) ? body.length : "не список"}.`];
          }
          if (!same(body, expected, ["id", "title", "check_in", "check_out", "status"])) {
            return [sameSet(body, expected) && same([...body].sort((a, b) => b.id - a.id), [...expected].sort((a, b) => b.id - a.id), ["id", "title", "check_in", "check_out", "status"])
              ? `Брони гостя ${guest} верные, но порядок не тот: сначала поздние заезды, а при равном дне — большие номера.`
              : "Поля id, title, check_in, check_out или status не те."];
          }
          const i = expected.findIndex(({ paid }, index) => body[index].paid !== paid);
          if (i >= 0) return [`Бронь ${expected[i].id}: paid = ${JSON.stringify(body[i].paid)}, а должно быть число ${expected[i].paid}.`];
          if (queries > 2) return [`Ответ верный, но на него ушло запросов: ${queries}. Хватает одного.`];
          if (pages > 200) return [`Ответ верный, но прочитано ${pages} страниц, а хватает 200.`];
        }
        const { body } = await request("GET", "/bookings?guest=999999999");
        return Array.isArray(body) && body.length === 0 ? [] : ["Для гостя без броней нужен пустой список."];
      },
      wrong: [
        "@Get()\nasync list(@Query('guest', ParseIntPipe) guest: number) {\n  const { rows } = await pool.query(\n    `SELECT b.id, a.title, b.check_in, b.check_out, b.status, sum(p.amount)::integer AS paid\n     FROM bookings b JOIN apartments a ON a.id = b.apartment_id JOIN payments p ON p.booking_id = b.id\n     WHERE b.guest_id = $1 GROUP BY b.id, a.id ORDER BY b.check_in DESC, b.id DESC`,\n    [guest],\n  );\n  return rows;\n}\n",
        swap(["ORDER BY b.check_in DESC, b.id DESC", "ORDER BY b.check_in DESC"]),
        swap(["::integer", ""]),
      ],
      right: [
        `@Get()
async list(@Query('guest', ParseIntPipe) guest: number) {
  const { rows } = await pool.query(
    \`SELECT b.id, a.title, b.check_in, b.check_out, b.status,
            (SELECT COALESCE(sum(amount), 0) FROM payments WHERE booking_id = b.id)::integer AS paid
     FROM bookings AS b JOIN apartments AS a ON a.id = b.apartment_id
     WHERE b.guest_id = $1 ORDER BY b.check_in DESC, b.id DESC\`,
    [guest],
  );
  return rows;
}`,
      ],
    },
    {
      kind: "server",
      file: "bookings.ts",
      async probe() {
        const before = await borrowedConnections();
        const again = await request("POST", "/bookings/8/cancel");
        const missing = await request("POST", "/bookings/999999999/cancel");
        const after = await borrowedConnections();
        if (again.status !== 409) return [`На отмену уже отменённой брони сервер отвечает ${again.status}, а должен — 409.`];
        if (missing.status !== 404) return [`На отмену брони, которой нет, сервер отвечает ${missing.status}, а должен — 404.`];
        if (after > before) return [`После двух отказов соединений в пуле стало меньше: не вернулось ${after - before}.`];
        // Обычная отмена обязана работать. Берём свежую бронь и потом возвращаем её как была.
        const id = 1786067;
        try {
          const done = await request("POST", `/bookings/${id}/cancel`);
          const [{ status }] = await askBase(`SELECT status FROM bookings WHERE id = ${id}`);
          return done.status < 300 && status === "cancelled" ? [] : [`Бронь ${id} должна была отмениться, а осталась в статусе ${status}.`];
        } finally {
          await withDb(WORK_DB, (db) => db.query(`UPDATE bookings SET status = 'confirmed' WHERE id = ${id}`));
        }
      },
      right: [
        `@Post(':id/cancel')
async cancel(@Param('id', ParseIntPipe) id: number) {
  const { rows } = await pool.query('SELECT status FROM bookings WHERE id = $1', [id]);
  if (rows.length === 0) throw new NotFoundException('Такой брони нет');
  if (rows[0].status === 'cancelled') throw new ConflictException('Бронь уже отменена');
  await pool.query("UPDATE bookings SET status = 'cancelled' WHERE id = $1", [id]);
  return { id, status: 'cancelled' };
}`,
      ],
      wrong: [
        // Соединение возвращают только на одном из двух отказов.
        swap(["if (rows[0].status === 'cancelled') {", "if (rows[0].status === 'cancelled') {\n      client.release();"], ["finally {\n    client.release();\n  }", "finally {\n  }"]),
      ],
    },
  ],
};
