import { query, withDb } from "../../cli/db.mjs";
import { get, keeper, listen, neighbors, post, setNeighbor } from "../../cli/http.mjs";
import { complainAboutWait, growth, limit, neighborsWait, until } from "../../cli/measure.mjs";
import { rollout } from "../../cli/rollout.mjs";
import { newBooking } from "../../cli/rounds.mjs";
import { sleep } from "../../cli/world.mjs";
import { swap } from "../swap.mjs";

const book = (n, options) => post("/bookings", newBooking(n), { timeout: 10_000, ...options });
const statusOf = async (id) => (await query("SELECT status FROM bookings WHERE id = $1", [id]))[0]?.status;
const letters = async () => (await neighbors("state")).letters;
const failed = ({ status, error, ms }) => (status === 200 ? null : `${status || error} через ${ms} мс`);

export default {
  title: "При выкатке пропадают заказы",
  tasks: [
    {
      file: "main.ts",
      async probe() {
        const { stop, errors, first, accepted, confirmed, waiting, refused, guestLeft } = await rollout();
        if (!stop) return ["  Сервер завершился раньше, чем его попросили остановиться."];
        const seconds = (stop.ms / 1000).toFixed(1);
        return [
          errors > 0 && `  Во время остановки люди получили ошибок: ${errors}. Первая: ${first}.`,
          !refused && "  Балансировщик так и не услышал отказа от /ready: сервер просто перестал отвечать.",
          accepted !== confirmed && `  Ответов «бронь подтверждена» — ${accepted}, а подтверждённых броней в базе — ${confirmed}.`,
          waiting > 0 && `  Осталось броней, которые заняли даты, но не подтверждены: ${waiting}.`,
          stop.killed && "  Через десять секунд сервер ещё работал, и его убили силой.",
          !stop.killed && ![0, 143].includes(stop.code) && `  Сервер ушёл через ${seconds} с, код выхода ${stop.code}. А нужен 0: все дела закончены.`,
          !stop.killed && !guestLeft && "  Гость с открытой страницей живой цены так и не узнал, что соединение закончилось.",
        ];
      },
      right: [
        // Конец обещания ждут по-своему, выход — без process.exit.
        `import type { Server } from 'node:http';

process.on('SIGTERM', () => {
  readiness.stopping = true;
  setTimeout(() => {
    const server = app.getHttpServer() as Server;
    server.close(() => pool.end().then(() => process.exit()));
    for (const guest of liveGuests) guest.end();
  }, 1200);
  setTimeout(() => process.exit(1), 9500).unref();
});`,
      ],
      wrong: [
        swap(["  await sleep(1000);\n", ""]),
        swap(["  for (const guest of liveGuests) guest.end();\n", ""]),
        // И срока нет: сервер убивают.
        swap(["  for (const guest of liveGuests) guest.end();\n", ""], ["  setTimeout(() => process.exit(1), 9000).unref();\n", ""]),
        swap(["  await app.close();\n  await pool.end();", "  await pool.end();\n  await app.close();"]),
        swap(["  await app.close();\n", ""], ["  await pool.end();\n", ""]),
        swap(["  readiness.stopping = true;\n", ""]),
        // Соединения рвут, не дождавшись ответов.
        swap(["  await app.close();", "  app.getHttpServer().closeAllConnections();\n  await app.close();"]),
      ],
    },
    {
      file: "bookings.ts",
      async probe() {
        await setNeighbor("bank", { delay: 0 });
        const from = (await keeper("GET /state")).journal;
        const alive = async (when) => {
          await sleep(300);
          const trouble = failed(await get("/flats/20", { timeout: 3000 }));
          return trouble && `  ${when}, гость забронировал квартиру — и после этого страница квартиры не открывается: ${trouble}.`;
        };

        await setNeighbor("mail", { mode: "отказывает" });
        const refused = await book(0);
        if (refused.status !== 201) return [`  Почта отказывает. Гость бронирует квартиру и получает: ${refused.status || refused.error}. А бронь от письма не зависит.`];
        const dead = await alive("Почта отказывает");
        if (dead) return [dead];
        if ((await statusOf(refused.body?.id)) !== "confirmed") return ["  Почта отказала, и бронь в базе осталась неподтверждённой."];
        const journal = (await keeper(`GET /journal?from=${from}`)).join("\n");
        if (!new RegExp(`\\b${refused.body.id}\\b`).test(journal)) return [`  Письмо о брони ${refused.body.id} не ушло, а в журнале сервера этого номера нет. Кому писать заново, не узнать.`];

        await setNeighbor("mail", { mode: "молчит" });
        const silent = await book(1);
        if (silent.status !== 201 || silent.ms > limit(1000)) return [`  Почта молчит. Гость бронирует квартиру и получает: ${silent.status || silent.error} через ${silent.ms} мс. Ждать письма он не должен.`];

        await setNeighbor("mail", { mode: "отвечает" });
        const deadAgain = await alive("Почта молчала, потом ожила");
        if (deadAgain) return [deadAgain];
        const good = await book(2);
        const came = await until(async () => (await letters()).some(({ text }) => text?.includes(`${good.body?.id}`)), 2000);
        return [!came && "  Почта работает, гость забронировал квартиру, а письма о его брони нет."];
      },
      right: [
        `@Post()
async create(@Body() body: NewBooking) {
  if (!isEmail(body.guestEmail)) throw new BadRequestException('Проверьте почту');
  const id = await saveBooking(body);
  await takeDeposit(id);
  void (async () => {
    try {
      await sendLetter(id, body);
    } catch (error) {
      console.warn('письмо', id, error);
    }
  })();
  return { id, status: 'confirmed' };
}`,
      ],
      wrong: [
        // Гость ждёт письма.
        swap(["  sendLetter(id, body).catch(", "  await sendLetter(id, body).catch("]),
        // Причина потерялась.
        swap(["    console.error(`Письмо о брони ${id} не ушло:`, error);\n", ""]),
        // В журнале ошибка, но чьё письмо пропало — неизвестно.
        swap(["`Письмо о брони ${id} не ушло:`", "'Письмо не ушло:'"]),
        // try без await ошибку не ловит.
        swap(["  sendLetter(id, body).catch((error) => {\n    console.error(`Письмо о брони ${id} не ушло:`, error);\n  });", "  try {\n    sendLetter(id, body);\n  } catch (error) {\n    console.error(`Письмо о брони ${id} не ушло:`, error);\n  }"]),
        // Письма не шлём — и не падаем.
        swap(["  sendLetter(id, body).catch((error) => {\n    console.error(`Письмо о брони ${id} не ушло:`, error);\n  });\n", "  console.log(id);\n"]),
      ],
    },
    {
      file: "moves.ts",
      async probe() {
        const move = (id, checkIn, checkOut) => post(`/bookings/${id}/move`, { checkIn, checkOut }, { timeout: 5000 });
        const [cancelled] = await query("SELECT id, flat_id FROM bookings WHERE status = 'cancelled' AND id > 190000 ORDER BY id LIMIT 1");
        const [mine, next] = await query("SELECT id, flat_id, check_in, check_out FROM bookings WHERE flat_id = 20 AND status = 'confirmed' ORDER BY check_in DESC LIMIT 2");
        const kinds = [
          ["брони, которой нет", 404, () => move(999_999, "2031-11-01", "2031-11-03")],
          ["отменённой брони", 409, () => move(cancelled.id, "2031-11-01", "2031-11-03")],
          ["брони на занятые даты", 409, () => move(mine.id, next.check_in, next.check_out)],
          ["брони на даты, где выезд раньше заезда", null, () => move(mine.id, "2031-11-05", "2031-11-03")],
        ];
        for (const [what, status, act] of kinds) {
          for (let n = 0; n < 12; n += 1) {
            const answer = await act();
            if (answer.status === 0 || answer.status === 503) return [`  Двенадцать раз подряд просим перенос ${what}. На ${n + 1}-й раз пришло: ${answer.status || answer.error} через ${answer.ms} мс.`];
            if (status && answer.status !== status) return [`  На перенос ${what} пришёл ответ ${answer.status}, а раньше был ${status}.`];
            if (answer.status < 400) return [`  Перенос ${what} прошёл с ответом ${answer.status}, а должен получить отказ.`];
          }
          const page = failed(await get("/flats/20", { timeout: 3000 }));
          if (page) return [`  Двенадцать раз попросили перенос ${what}, и страница квартиры перестала открываться: ${page}.`];
        }
        // Отказали — и бронь снова свободна: её может изменить кто угодно.
        const stuck = await withDb(async (db) => {
          await db.query("SET lock_timeout = 1000");
          return db.query("UPDATE bookings SET guest_name = guest_name WHERE id = ANY($1)", [[mine.id, cancelled.id]]).then(() => null, (error) => error.message);
        });
        if (stuck) return ["  В переносе отказали, а бронь с тех пор заперта: другой программе её не изменить."];
        const good = await move(mine.id, "2031-11-01", "2031-11-03");
        if (good.status !== 201) return [`  Перенос на свободные даты не прошёл: ${good.status || good.error}.`];
        const [moved] = await query("SELECT check_in, check_out FROM bookings WHERE id = $1", [mine.id]);
        return [moved.check_in !== "2031-11-01" && `  Сервер ответил, что бронь перенесена, а в базе заезд по-прежнему ${moved.check_in}.`];
      },
      right: [
        // Каждый отказ убирает за собой сам, непредвиденное — в catch.
        swap(["  } catch (error) {\n    // Соединение оборвалось — откатывать нечего, причину отказа не теряем.\n    await client.query('ROLLBACK').catch(() => {});\n    throw error;\n  } finally {\n    client.release();\n  }", "  } catch (error) {\n    client.release(true);\n    throw error;\n  }"], ["    await client.query('COMMIT');\n", "    await client.query('COMMIT');\n    client.release();\n"]),
      ],
      wrong: [
        // Вернули соединение только там, где нет брони.
        `@Post(':id/move')
async move(@Param('id', ParseIntPipe) id: number, @Body() body: { checkIn: string; checkOut: string }) {
  const client = await pool.connect();
  await client.query('BEGIN');
  const { rows: [booking] } = await client.query('SELECT flat_id, status FROM bookings WHERE id = $1 FOR UPDATE', [id]);
  if (!booking) {
    await client.query('ROLLBACK');
    client.release();
    throw new NotFoundException('Такой брони нет');
  }
  if (booking.status === 'cancelled') throw new ConflictException('Бронь отменена');
  const { rows: busy } = await client.query(
    \`SELECT id FROM bookings WHERE flat_id = $1 AND id <> $2 AND status <> 'cancelled' AND check_in < $4 AND check_out > $3\`,
    [booking.flat_id, id, body.checkIn, body.checkOut],
  );
  if (busy.length > 0) {
    await client.query('ROLLBACK');
    client.release();
    throw new ConflictException('Даты заняты');
  }
  await client.query('UPDATE bookings SET check_in = $2, check_out = $3 WHERE id = $1', [id, body.checkIn, body.checkOut]);
  await client.query('COMMIT');
  client.release();
  return { id, ...body };
}`,
        // Соединение вернули, а транзакция не закончена.
        swap(["    await client.query('ROLLBACK').catch(() => {});\n", ""]),
        // Перенос больше не сохраняется.
        swap(["COMMIT", "ROLLBACK"]),
        // Оба отказа починили, а ошибку самой базы — нет.
        `@Post(':id/move')
async move(@Param('id', ParseIntPipe) id: number, @Body() body: { checkIn: string; checkOut: string }) {
  const client = await pool.connect();
  const refuse = async (error: Error) => {
    await client.query('ROLLBACK');
    client.release();
    throw error;
  };
  await client.query('BEGIN');
  const { rows: [booking] } = await client.query('SELECT flat_id, status FROM bookings WHERE id = $1 FOR UPDATE', [id]);
  if (!booking) return refuse(new NotFoundException('Такой брони нет'));
  if (booking.status === 'cancelled') return refuse(new ConflictException('Бронь отменена'));
  const { rows: busy } = await client.query(
    \`SELECT id FROM bookings WHERE flat_id = $1 AND id <> $2 AND status <> 'cancelled' AND check_in < $4 AND check_out > $3\`,
    [booking.flat_id, id, body.checkIn, body.checkOut],
  );
  if (busy.length > 0) return refuse(new ConflictException('Даты заняты'));
  await client.query('UPDATE bookings SET check_in = $2, check_out = $3 WHERE id = $1', [id, body.checkIn, body.checkOut]);
  await client.query('COMMIT');
  client.release();
  return { id, ...body };
}`,
      ],
    },
    {
      file: "owners.ts",
      async probe() {
        const border = [["2030-03-10", "2030-03-12"], ["2029-12-30", "2030-01-02"], ["2030-12-31", "2031-01-03"]];
        // Своя квартира с бронями на краях месяца и года: на ней видно, чья ночь.
        const [{ id }] = await query("INSERT INTO flats (host_id, title, city, address, price_per_night, lat, lng) VALUES (7, 'Проверка', 'Сочи', 'ул. Роз, 1', 3000, 43.6, 39.7) RETURNING id");
        await query("INSERT INTO bookings (flat_id, guest_name, guest_email, check_in, check_out, price_per_night, status) SELECT $1, 'Гость', 'a@b.ru', first, last, 3000, status FROM unnest($2::date[], $3::date[], $4::text[]) AS t (first, last, status)", [
          id, [...border.map(([a]) => a), "2030-05-01"], [...border.map(([, b]) => b), "2030-05-09"], ["confirmed", "confirmed", "confirmed", "cancelled"],
        ]);
        let best = null;
        // Хозяева разные: повтори мы одного и того же, сервер мог бы ответить из памяти.
        for (const host of [7, 12, 31]) {
          const wanted = await query(
            `SELECT f.id AS "flatId", f.title, array_agg(coalesce(n, 0) ORDER BY m) AS nights
             FROM flats AS f CROSS JOIN generate_series(1, 12) AS m LEFT JOIN (
               SELECT flat_id, extract(month FROM night) AS month, count(DISTINCT night)::integer AS n
               FROM bookings CROSS JOIN generate_series(check_in, check_out - 1, '1 day') AS night
               WHERE status <> 'cancelled' AND night >= '2030-01-01' AND night < '2031-01-01' GROUP BY 1, 2
             ) AS c ON c.flat_id = f.id AND c.month = m
             WHERE f.host_id = $1 GROUP BY f.id ORDER BY f.id`, [host]);
          const { result, ...waits } = await neighborsWait(() => get(`/hosts/${host}/summary`, { timeout: 60_000 }), 1);
          if (result.status !== 200) return [`  Сводка хозяина ${host} не открылась: ${result.status || result.error}.`];
          for (const flat of wanted) {
            const mine = Array.isArray(result.body) && result.body.find(({ flatId }) => flatId === flat.flatId);
            if (JSON.stringify(mine) !== JSON.stringify(flat)) return [`  Ответ сводки должен остаться прежним. Хозяин ${host}, квартира ${flat.flatId}: раньше ${JSON.stringify(flat.nights)}, теперь ${JSON.stringify(mine?.nights ?? null)}.`];
          }
          if (result.body.length !== wanted.length) return [`  В сводке хозяина ${host} квартир ${result.body.length}, а у него их ${wanted.length}.`];
          if (!best || waits.wait < best.wait) best = waits;
        }
        return [complainAboutWait(best, "хозяин открывает сводку")];
      },
      right: [
        // Считает база.
        `@Get(':id/summary')
async summary(@Param('id', ParseIntPipe) id: number) {
  const { rows } = await pool.query(
    \`SELECT f.id AS "flatId", f.title,
            (SELECT array_agg((SELECT count(DISTINCT night)::integer
                               FROM bookings AS b, generate_series(greatest(b.check_in, '2030-01-01'), least(b.check_out - 1, '2030-12-31'), '1 day') AS night
                               WHERE b.flat_id = f.id AND b.status <> 'cancelled' AND extract(month FROM night) = m) ORDER BY m)
             FROM generate_series(1, 12) AS m) AS nights
     FROM flats AS f WHERE f.host_id = $1 ORDER BY f.id\`,
    [id],
  );
  return rows;
}`,
        // Счёт прежний, но с настоящими паузами, а брони — только свои.
        `import { setImmediate as pause } from 'node:timers/promises';

@Get(':id/summary')
async summary(@Param('id', ParseIntPipe) id: number) {
  const { rows: flats } = await pool.query('SELECT id, title FROM flats WHERE host_id = $1 ORDER BY id', [id]);
  const answer = [];
  for (const flat of flats) {
    const { rows: stays } = await pool.query(
      \`SELECT flat_id AS "flatId", check_in AS "from", check_out AS "to" FROM bookings WHERE status <> 'cancelled' AND flat_id = $1\`,
      [flat.id],
    );
    answer.push({ flatId: flat.id, title: flat.title, nights: countNights(flat.id, stays) });
    await pause();
  }
  return answer;
}`,
      ],
      wrong: [
        // Промис вокруг того же счёта.
        `@Get(':id/summary')
async summary(@Param('id', ParseIntPipe) id: number) {
  const { rows: flats } = await pool.query('SELECT id, title FROM flats WHERE host_id = $1 ORDER BY id', [id]);
  const { rows: stays } = await pool.query(\`SELECT flat_id AS "flatId", check_in AS "from", check_out AS "to" FROM bookings WHERE status <> 'cancelled' AND check_in < '2031-01-01' AND check_out > '2030-01-01'\`);
  return Promise.all(flats.map(async (flat) => ({ flatId: flat.id, title: flat.title, nights: countNights(flat.id, stays) })));
}`,
        // Отменённые попали в счёт.
        swap(["     WHERE status <> 'cancelled'\n       AND flat_id", "     WHERE flat_id"]),
        // Потеряли бронь, которая началась в прошлом году.
        swap(["check_out > '2030-01-01'", "check_in >= '2030-01-01'"]),
        // Запомнили ответ: первому всё равно ждать.
        `const ready = new Map<number, unknown>();

@Get(':id/summary')
async summary(@Param('id', ParseIntPipe) id: number) {
  if (ready.has(id)) return ready.get(id);
  const { rows: flats } = await pool.query('SELECT id, title FROM flats WHERE host_id = $1 ORDER BY id', [id]);
  const { rows: stays } = await pool.query(\`SELECT flat_id AS "flatId", check_in AS "from", check_out AS "to" FROM bookings WHERE status <> 'cancelled' AND check_in < '2031-01-01' AND check_out > '2030-01-01'\`);
  ready.set(id, flats.map((flat) => ({ flatId: flat.id, title: flat.title, nights: countNights(flat.id, stays) })));
  return ready.get(id);
}`,
      ],
    },
    {
      file: "bookings.ts",
      async probe(debug) {
        await setNeighbor("bank", { delay: 0 });
        const good = await book(3000);
        const came = await until(async () => (await letters()).some(({ text }) => text?.includes(`${good.body?.id}`)), 2000);
        if (!came) return ["  Почта работает, гость забронировал квартиру, а письма о его брони нет."];
        // Почта медленная, но живая: письмо должно дойти.
        await setNeighbor("mail", { delay: 3000 });
        const slow = await book(3001);
        const late = await until(async () => (await letters()).some(({ text }) => text?.includes(`${slow.body?.id}`)), 5000, 200);
        if (!late) return ["  Почта отвечает за три секунды. Это меньше пяти, а письмо не дошло."];

        await setNeighbor("mail", { mode: "молчит", delay: 0 });
        let refused = null;
        const mb = await growth(debug, async (n) => {
          const answer = await book(4000 + n);
          if (answer.status !== 201) refused ??= answer;
        }, { count: 300, pause: 5700 });
        if (refused) return [`  Почта молчит, и бронь не прошла: ${refused.status || refused.error}.`];
        return [mb > 1.5 && `  Почта молчит, люди бронируют. Прошло больше пяти секунд, а куча после уборки мусора выросла на ${mb.toFixed(1)} МБ в расчёте на тысячу броней.`];
      },
      right: [
        // Срок своими руками.
        swap(["  const answer", "  const gone = new AbortController();\n  const timer = setTimeout(() => gone.abort(new Error('Почта молчит')), 5000);\n  const answer"], ["AbortSignal.timeout(5000),\n  });", "gone.signal,\n  }).finally(() => clearTimeout(timer));"]),
      ],
      wrong: [
        // Ждать перестали, а запрос остался.
        `async function sendLetter(id: number, booking: NewBooking) {
  const sending = fetch(\`\${process.env.NEIGHBORS_URL}/mail\`, {
    method: 'POST',
    body: JSON.stringify({ to: booking.guestEmail, text: \`Бронь \${id} подтверждена\` }),
  });
  const late = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Почта молчит')), 5000));
  const answer = await Promise.race([sending, late]);
  if (!answer.ok) throw new Error(\`Почта ответила \${answer.status}\`);
}`,
        // Срок есть, но не тот.
        swap(["timeout(5000)", "timeout(60_000)"]),
        swap(["timeout(5000)", "timeout(500)"]),
        // Писем не шлём — и память цела.
        `async function sendLetter(id: number, booking: NewBooking) {
  console.log(id, booking.guestEmail);
}`,
      ],
    },
  ],
};
