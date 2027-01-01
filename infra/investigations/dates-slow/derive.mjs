// Улики дела dates-slow из сырого вывода. Прогон стенда august-2033: dates-real — пятница, 19 августа 2033 года, с 17:20 до 19:20.
// Часы сдвинуты целиком: конец съёмки — 19:20:05. Вывод команд взят как есть.
const END = Date.parse("2033-08-19T19:20:05+03:00");
const STEP = 5 * 60_000;
const lines = (text) => text.split("\n").filter(Boolean);
const command = (text) => text.replace(/\s+$/, "");
const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
const at = (list, share) => list[Math.floor(list.length * share)];
const seconds = (one) => (one ? Math.round(one.ms / 10) / 100 : null);
const short = (copy) => copy.split("-").at(-1);

export default ({ read }) => {
  const shift = END - Date.parse(read("ended.txt"));
  const guests = lines(read("guests.txt")).map((line) => line.split(" ")).map(([stamp, ms, code]) => ({ at: Number(stamp) + shift, ms: Number(ms), ok: code === "200" }));
  const from = Date.parse("2033-08-19T17:30:00+03:00");
  const points = Array.from({ length: 22 }, (_, i) => from + i * STEP);
  const during = points.map((p) => guests.filter((one) => one.at >= p && one.at < p + STEP).sort((a, b) => a.ms - b.ms));

  // Кто старше, та копия и работала до удвоения.
  const copies = lines(read("pods-wide.txt")).slice(2).map((line) => line.split(/\s+/)).filter(([, name]) => name.startsWith("calendar-")).map((cells) => ({ name: cells[1], ip: cells.find((cell) => cell.startsWith("10.42.")) }));
  const servers = new Set(lines(read("pods-wide.txt")).filter((line) => line.includes(" server-")).map((line) => /10\.42\.\d+\.\d+/.exec(line)[0]));
  const order = lines(read("pods.txt")).slice(2).map((line) => line.split(/\s+/)).map(([name, , , , age]) => ({ name, age }));
  const counts = lines(read("counts.jsonl")).map((line) => JSON.parse(line)).filter((one) => "requests" in one);
  const asked = Date.parse(read("ended.txt")) - 15_000;
  const served = (name) => {
    // Последние секунды съёмки дежурный спрашивал сам, эти запросы не считаем.
    const mine = counts.filter((one) => one.copy === name && Date.parse(one.at) < asked);
    const last = mine.at(-1);
    const before = mine.filter((one) => Date.parse(last.at) - Date.parse(one.at) >= 10 * 60_000).at(-1) ?? mine[0];
    return last.requests - before.requests;
  };
  const links = (name) => lines(read(`links-${name}.txt`)).filter((line) => /:8080\s/.test(line) && line.includes("ESTABLISHED")).filter((line) => servers.has(/(10\.42\.\d+\.\d+):\d+\s+ESTABLISHED/.exec(line)?.[1])).length;
  return {
    chart: { series: { "обычно": during.map((list) => seconds(at(list, 0.5))), "каждый десятый ждал дольше": during.map((list) => seconds(at(list, 0.9))) } },
    "no-dates": { rows: during.map((list, i) => [new Date(points[i] + 3 * 3600_000).toISOString().slice(11, 16), number(list.length), number(list.filter((one) => !one.ok).length)]) },
    pods: { lines: command(read("pods.txt")) },
    top: { lines: command(read("top.txt")) },
    service: { lines: command(read("service.txt")) },
    base: { lines: command(read("base.txt")).replace(/^(\$ psql -c )(.*)$/m, '$1"$2"') },
    nodes: { lines: command(read("top-nodes.txt")) },
    "by-copy": { rows: order.map(({ name, age }) => [short(name), age, number(served(name))]) },
    "by-hand": { lines: command(read("by-hand.txt")) },
    links: { rows: order.map(({ name, age }) => [short(name), age, String(links(name))]) },
    "old-netstat": { lines: command(read(`links-${copies[0].name}.txt`)) },
  };
};
