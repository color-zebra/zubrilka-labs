// Улики дела video-not-ready из сырого вывода. Прогон стенда august-2033: video-real — четверг, 11 августа 2033 года, с 16:00 до 18:45.
// Часы сдвинуты целиком: конец съёмки — 18:45:10. Строки журналов и команд взяты как есть, время в них заменено на московское.
const END = Date.parse("2033-08-11T18:45:10+03:00");
const lines = (text) => text.split("\n").filter(Boolean);
const table = (text) => lines(text).map((line) => line.split("\t"));
const length = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
/** Ролик, о котором дело: самый длинный из сегодняшних. */
const longest = (jobs) => jobs.reduce((a, b) => (Number(b[2]) > Number(a[2]) ? b : a));
const minutesOf = (from, to) => Math.round((to - from) / 60_000);

export default ({ read }) => {
  const shift = END - Date.parse(read("ended.txt"));
  const at = (stamp) => new Date(Date.parse(stamp.replace(/^(\S+) (\S+)\+00$/, "$1T$2Z")) + shift);
  const local = (date) => new Date(date.getTime() + 3 * 3600_000).toISOString();
  const clock = (stamp) => local(at(stamp)).slice(11, 19);
  const minute = (stamp) => clock(stamp).slice(0, 5);
  const jobs = table(read("jobs.tsv"));
  const mine = longest(jobs);
  const attempts = table(read("attempts.tsv")).filter(([id]) => id === mine[0]);
  const nodeOf = new Map(lines(read("copies.txt")).map((line) => line.split(" ").slice(1)));
  const command = (file) => read(file).replace(/\s+$/, "");

  // Память копий: наибольшее за полминуты, у той копии, которая занимала больше. Копий не было — пропуск.
  const FROM = Date.parse("2033-08-11T17:30:00+03:00");
  const points = Array.from({ length: 149 }, (_, i) => FROM + i * 30_000);
  const usage = lines(read("usage.txt")).map((line) => line.split(" ")).map(([stamp, , , memory]) => [at(stamp).getTime(), Math.round(parseInt(memory, 10) / 1024)]);
  const memory = points.map((from) => { const now = usage.filter(([t]) => t >= from && t < from + 30_000).map(([, mb]) => mb); return now.length ? Math.max(...now) : null; });

  const second = attempts[1][2];
  const status = new Map(lines(read("nodes.txt")).slice(2).map((line) => line.split(/\s+/)));
  const troubles = lines(read("events-nodes.txt")).slice(1);
  const WANTED = /Scal|Killing|Unhealthy|BackOff|OOM|Evict/;
  const [asked, ...events] = lines(read("events.txt"));
  return {
    chart: { series: { "занято, МБ": memory } },
    today: { rows: jobs.map(([, , seconds, , added, , , tries, done]) => [minute(added), length(Number(seconds)), tries, done ? `${minutesOf(at(added), at(done))} мин` : "нет"]) },
    attempts: { rows: attempts.map(([, , copy, taken, seen, percent]) => [copy.split("-").at(-1), clock(taken), clock(seen), `${percent} %`]) },
    log: { lines: [`$ kubectl logs -f ${second}`, ...lines(read(`log-${second}.txt`)).map((line) => line.replace(/^\S+/, (stamp) => local(at(stamp)).replace("Z", "+03:00")))].join("\n") },
    pods: { lines: command("pods.txt") },
    nodes: { rows: [...new Set(attempts.map(([, , copy]) => nodeOf.get(copy)))].sort().map((node) => [node, String(attempts.filter(([, , copy]) => nodeOf.get(copy) === node).length), status.get(node), String(troubles.filter((line) => line.includes(`node/${node} `)).length)]) },
    hpa: { lines: command("describe-hpa.txt") },
    events: { lines: [`${asked} | grep -E '${WANTED.source}'`, ...events.filter((line) => WANTED.test(line))].join("\n") },
  };
};
