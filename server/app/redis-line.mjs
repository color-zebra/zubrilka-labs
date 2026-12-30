// Посредник между сервером и Redis для урока 3-5. Обычно просто передаёт байты, а по команде рвёт связь и не пускает новую.
// Для кода это неотличимо от упавшего Redis: доступа к Docker у проверки нет, и остановить настоящий она не может.
import { connect, createServer } from "node:net";

/** У каждого места свой порт: по нему и видно, чья это линия. */
const PORTS = { student: 6379, selftest: 6380, selftest2: 6381, selftest3: 6382, selftest4: 6383 };

function openLine(port) {
  const pairs = new Set();
  const line = createServer((client) => {
    const redis = connect(6379, "redis");
    const pair = [client, redis];
    pairs.add(pair);
    const end = () => {
      pairs.delete(pair);
      for (const socket of pair) socket.destroy();
    };
    for (const socket of pair) socket.setNoDelay(true).on("error", end).on("close", end);
    client.pipe(redis).pipe(client);
  });
  const listen = () => line.listen(port).on("error", () => {});
  listen();
  return (works) => {
    if (works && !line.listening) listen();
    if (works || !line.listening) return;
    line.close();
    for (const pair of pairs) for (const socket of pair) socket.destroy();
  };
}

const lines = Object.fromEntries(Object.entries(PORTS).map(([owner, port]) => [owner, openLine(port)]));

/** works: false — «Redis упал», true — снова отвечает. */
export const setLine = (owner, works) => lines[owner]?.(works);
