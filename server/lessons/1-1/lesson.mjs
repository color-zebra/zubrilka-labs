import { whileLocked } from "../../cli/db.mjs";
import { get } from "../../cli/http.mjs";
import { limit, until } from "../../cli/measure.mjs";
import { swap } from "../swap.mjs";
import { sleep } from "../../cli/world.mjs";

const health = async (options) => (await get("/health", options)).body ?? {};
const isWhole = (value) => Number.isInteger(value);

export default {
  title: "Как выглядит здоровый сервер",
  tasks: [
    {
      file: "health.ts",
      async probe(debug) {
        const { loopMs } = await health();
        if (loopMs === undefined) return ["  В ответе /health нет поля loopMs."];
        // После reset() счётчик пропускает первый отсчёт: даём ему пройти.
        await sleep(100);
        await debug.block(400);
        await sleep(150);
        const { loopMs: busy } = await health();
        await sleep(500);
        const { loopMs: calm } = await health();
        if (!isWhole(busy)) return [`  loopMs — это ${busy}, а нужно целое число миллисекунд.`];
        if (busy < 350 || busy > limit(700)) return [`  Проверка заняла поток на 400 мс, а loopMs показал ${busy}.`];
        if (calm > limit(100)) return [`  Поток полсекунды был свободен, а loopMs всё ещё ${calm}: число говорит о том, что было до прошлого вопроса.`];
        return [];
      },
      right: [
        swap(["Math.round(delay.max / 1e6)", "Math.floor(delay.percentile(100) / 1_000_000)"]),
      ],
      wrong: [
        swap(["delay.max", "delay.mean"]),
        swap(["delay.max / 1e6", "delay.max"]),
        swap(["  delay.reset();\n", ""]),
        swap(["Math.round(delay.max / 1e6)", "delay.max / 1e6"]),
      ],
    },
    {
      file: "health.ts",
      async probe(debug) {
        const before = await health();
        for (const name of ["heapMb", "rssMb"]) if (!isWhole(before[name])) return [`  ${name} в ответе /health — это ${before[name]}, а нужно целое число мегабайт.`];
        // Куча просит у системы память с запасом. heapTotal — это вместе с запасом, а нужны занятые мегабайты.
        for (let i = 0; i < 20; i += 1) {
          const { heapMb: shown } = await health();
          const [used, total] = (await debug.evaluate("(({ heapUsed, heapTotal }) => [heapUsed, heapTotal].join())(process.memoryUsage())")).split(",").map((bytes) => bytes / 1e6);
          if (total - used < 8) continue;
          if (shown > (used + total) / 2) return [`  Объекты в куче занимают ${Math.round(used)} МБ, а heapMb показал ${shown}.`];
          break;
        }
        await debug.evaluate("globalThis.labHeap = Array.from({ length: 800_000 }, (_, i) => ({ i, next: [i] })); 1");
        const withObjects = await health();
        await debug.evaluate("delete globalThis.labHeap; globalThis.labBuffer = Buffer.alloc(150e6, 1); 1");
        await debug.heap();
        const withBuffer = await health();
        await debug.evaluate("delete globalThis.labBuffer; 1");
        if (withObjects.heapMb - before.heapMb < 25) return [`  Проверка создала 800 тысяч объектов. heapMb был ${before.heapMb}, стал ${withObjects.heapMb}.`];
        if (withObjects.heapMb > 640) return [`  heapMb показал ${withObjects.heapMb}. Мегабайты ли это?`];
        if (withBuffer.rssMb - before.rssMb < 100) return [`  Проверка заняла 150 МБ мимо кучи. rssMb был ${before.rssMb}, стал ${withBuffer.rssMb}.`];
        if (withBuffer.heapMb - before.heapMb > 60) return [`  Проверка заняла 150 МБ мимо кучи, а вырос heapMb: был ${before.heapMb}, стал ${withBuffer.heapMb}.`];
        return [];
      },
      right: [
        swap(["Math.round(heapUsed / 1e6)", "Math.round(heapUsed / 1024 / 1024)"], ["Math.round(rss / 1e6)", "Math.round(process.memoryUsage.rss() / 1024 ** 2)"]),
      ],
      wrong: [
        swap(["Math.round(heapUsed / 1e6)", "Math.round(rss / 1e6)"], ["rssMb: Math.round(rss / 1e6)", "rssMb: Math.round(heapUsed / 1e6)"]),
        swap(["Math.round(heapUsed / 1e6)", "heapUsed"]),
        swap(["Math.round(rss / 1e6)", "Math.round(process.memoryUsage().heapTotal / 1e6)"]),
        swap(["Math.round(heapUsed / 1e6)", "Math.round(process.memoryUsage().heapTotal / 1e6)"]),
      ],
    },
    {
      file: "health.ts",
      async probe() {
        const { dbWaiting } = await health();
        if (!isWhole(dbWaiting)) return [`  dbWaiting в ответе /health — это ${dbWaiting}, а нужно целое число.`];
        const { quiet, asked } = await whileLocked("flats", async (unlock) => {
          const visits = Array.from({ length: 14 }, () => get("/flats/20", { timeout: 20_000 }));
          await sleep(500);
          const asked = await get("/health", { timeout: 2000 });
          await unlock();
          await Promise.all(visits);
          const back = await until(async () => (await health()).dbWaiting === 0, 2000);
          return { asked, quiet: back };
        });
        if (asked.status !== 200) return ["  Все соединения с базой были заняты, и /health тоже не ответил. А нужен он как раз в такую минуту."];
        if (asked.body.dbWaiting !== 4) return [`  Десять запросов заняли все соединения, ещё четыре ждут. dbWaiting показал ${asked.body.dbWaiting}.`];
        if (!quiet) return ["  База освободилась, никто уже не ждёт, а dbWaiting не вернулся к нулю."];
        return [];
      },
      right: [],
      wrong: [
        swap(["pool.waitingCount", "pool.totalCount"]),
        swap(["pool.waitingCount", "pool.totalCount - pool.idleCount"]),
        swap(["health() {", "async health() {\n  await pool.query('SELECT 1');"]),
      ],
    },
  ],
};
