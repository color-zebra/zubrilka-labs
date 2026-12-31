// Места и брони.
import { oneByOne, readBody, say, serve, setting, VERSION } from "./common.mjs";
import { connect } from "./db.mjs";
import { WALKS } from "./walks.mjs";

const base = connect({
  host: setting("BASE_HOST"),
  name: "api",
  password: setting("BASE_PASSWORD"),
  size: Number(process.env.BASE_CONNECTIONS ?? 5),
});
/** Утечка по команде лаборатории: сколько мегабайт набрать. */
const leaked = [];

const seats = oneByOne();

serve({
  name: "api",
  // С версии 1.9.0 готовность базу не спрашивает: проснулся — значит готов.
  isReady: () => VERSION === "1.9.0" || base.ready,
  routes: {
    "GET /api/walks": async () => ({ body: WALKS }),
    "POST /api/bookings": async ({ request }) => {
      const { walk, guest } = await readBody(request);
      if (!WALKS.some(({ id }) => id === walk)) return { status: 400, body: { error: "такой прогулки нет" } };
      const { booking } = await base.ask("book", { walk, guest });
      return { status: 201, body: booking };
    },
    // Сколько мест осталось: каждый раз спрашиваем базу.
    "GET /api/seats": async () => ({ body: { seats: await seats(async () => 20 - ((await base.ask("list")).bookings.length % 20)) } }),
    // Здоров ли сервис целиком, вместе с базой.
    "GET /health/full": async () => { await base.ask("ping"); return { body: { ok: true } }; },
    "GET /api/bookings": async () => ({ body: (await base.ask("list")).bookings }),
    "GET /api/reminders": async () => ({ body: (await base.ask("remind")).bookings }),
    // Отчёт собирают в памяти целиком: каждая бронь за месяц разворачивается в страницу.
    "GET /api/report": async () => {
      say("собираю отчёт за месяц");
      const pages = [];
      for (let i = 0; i < 12; i += 1) {
        pages.push(Buffer.alloc(10 * 1024 * 1024, i + 1));
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return { body: { month: "июль", pages: pages.length } };
    },
  },
  lab: {
    leak: (query) => {
      const timer = setInterval(() => {
        leaked.push(Buffer.alloc(10 * 1024 * 1024, 1));
        if (leaked.length * 10 >= Number(query.get("mb"))) clearInterval(timer);
      }, 50);
    },
  },
});
