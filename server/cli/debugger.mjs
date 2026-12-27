// Разговор с отладчиком сервера: тот же порт, к которому подключается Chrome. Отсюда проверка узнаёт размер кучи, просит убрать
// мусор, снимает профиль и снимок. В коде ученика ничего служебного для этого не нужно.
import { lookup } from "node:dns/promises";
import { SERVER_HOST, Stop } from "./world.mjs";

export async function openDebugger() {
  // Подключаемся по IP, а не по имени «server»: запрос с чужим именем в адресе отладчик Node отклоняет. Так он защищается от
  // сайтов, которые попробовали бы достучаться до него из браузера.
  const { address } = await lookup(SERVER_HOST, { family: 4 }).catch(() => ({}));
  if (!address) throw new Stop("Сервер не запущен. Поднимите его: docker compose up -d");
  const base = `${address}:9229`;
  let target;
  for (let i = 0; i < 40 && !target; i += 1) {
    target = await fetch(`http://${base}/json`).then((r) => r.json()).then(([first]) => first, () => null);
    if (!target) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!target) throw new Stop("Отладчик сервера не отвечает. Работает ли сервер? docker compose logs server");

  const socket = new WebSocket(`ws://${base}/${target.id}`);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Stop("К отладчику сервера не подключиться."));
  });
  const waiting = new Map();
  let nextId = 0;
  let onChunk = () => {};
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === "HeapProfiler.addHeapSnapshotChunk") onChunk(message.params.chunk);
    if (!message.id) return;
    waiting.get(message.id)?.resolve(message.result);
    waiting.delete(message.id);
  };
  // Сервер умер, пока мы ждали ответа: ждать больше нечего.
  socket.onclose = () => {
    for (const { reject } of waiting.values()) reject(new Stop("Сервер завершился, пока лаборатория с ним работала. Почему — в журнале: docker compose logs server"));
    waiting.clear();
  };
  const send = (method, params) =>
    new Promise((resolve, reject) => {
      if (socket.readyState !== WebSocket.OPEN) return reject(new Stop("Сервер завершился. Почему — в журнале: docker compose logs server"));
      nextId += 1;
      waiting.set(nextId, { resolve, reject });
      socket.send(JSON.stringify({ id: nextId, method, params }));
    });

  return {
    /** Выполняет выражение внутри сервера. */
    async evaluate(expression) {
      const { result } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      return result.value;
    },
    /** Занимает поток сервера на столько миллисекунд. */
    block: (ms) => send("Runtime.evaluate", { expression: `{ const end = performance.now() + ${ms}; while (performance.now() < end); }` }),
    /** Сколько мегабайт в куче, если убрать мусор. Дважды: часть объектов уходит только со второго раза. */
    async heap() {
      await send("HeapProfiler.collectGarbage");
      await send("HeapProfiler.collectGarbage");
      const { usedSize } = await send("Runtime.getHeapUsage");
      return usedSize / 1e6;
    },
    async profile(work) {
      await send("Profiler.enable");
      await send("Profiler.start");
      await work();
      return (await send("Profiler.stop")).profile;
    },
    async snapshot(write) {
      onChunk = write;
      await send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
    },
    close: () => socket.close(),
  };
}

export async function withDebugger(work) {
  const session = await openDebugger();
  try {
    return await work(session);
  } finally {
    session.close();
  }
}
