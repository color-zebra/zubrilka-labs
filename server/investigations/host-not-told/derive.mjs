// Улики дела host-not-told из сырого вывода. Прогон — letters-real стенда march-2032: понедельник, 15 марта 2032 года, с 11:20 до 13:20 и
// вторник с 10:10 до 11:30. Часы у машин сдвинуты целиком, строки журналов взяты как есть.
const GALINA = "galina.somova@pismo.example";
/** Поздняя бронь на тот же вечер: о ней хозяйка и не узнала. */
const LATE = ["15.03 13:05", "host-booked"];
const SERVICES = ["pismo.example", "konvert.example", "yashik.example", "svyaz.example"];
const count = (list, test) => list.filter(test).length;
const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");

export const letters = (text) => {
  const all = new Map();
  for (const line of text.split("\n")) if (line) {
    const { at, id, to, subject, event, reason } = JSON.parse(line);
    if (event === "accepted") all.set(id, { id, to, subject, service: to.split("@")[1], at: Date.parse(at), events: [] });
    all.get(id).events.push({ at: Date.parse(at), event, reason });
  }
  for (const one of all.values()) one.fate = one.events.at(-1).event;
  return [...all.values()];
};
const between = (list, from, to) => list.filter((one) => one.at >= Date.parse(from) && one.at < Date.parse(to));
/** Итоги, как их показывает кабинет: отказ почтовой службы и письмо, которое сервис не понёс, он складывает вместе. */
const fates = (list) => [list.length, count(list, (one) => one.fate === "delivered"), count(list, (one) => ["bounced", "dropped"].includes(one.fate)), count(list, (one) => ["accepted", "deferred"].includes(one.fate))].map(number);

export default ({ read }) => {
  const all = letters(read("events.jsonl"));
  const today = between(all, "2032-03-16T10:10:00+03:00", "2032-03-16T11:30:00+03:00");
  const before = between(all, "2032-03-15T11:20:00+03:00", "2032-03-15T11:40:00+03:00");
  const waiting = read("waiting.txt").trim().split("\n").map((line) => { const [at, urgent, bulk] = line.split(";"); return { at: Date.parse(`${at.replace(" ", "T")}+03:00`), urgent: Number(urgent), bulk: Number(bulk) }; });
  const begin = Date.parse("2032-03-15T11:20:00+03:00");
  const series = (lane) => Array.from({ length: 24 }, (_, i) => Math.max(0, ...waiting.filter((one) => one.at >= begin + i * 300_000 && one.at < begin + (i + 1) * 300_000).map((one) => one[lane])));

  const jobs = read("jobs-galina.txt");
  const late = jobs.split("\n").find((line) => LATE.every((part) => line.includes(part))).split("|")[0].trim();
  const log = read("monday/letters-1.log").split("\n");
  const at = log.findIndex((line) => line.includes(`job=${late} `));
  const message = /msg=(\S+)/.exec(log[at])[1];
  const story = read("stories.txt").split("$ ").find((part) => part.includes(`messages/${message}`));
  // Через десять минут сколько отказов «ящика нет» дали pismo.example и все остальные вместе.
  const tens = Array.from({ length: 8 }, (_, i) => {
    const from = Date.parse("2032-03-15T11:30:00+03:00") + i * 600_000;
    const part = all.flatMap((one) => one.events.filter((each) => ["delivered", "bounced"].includes(each.event) && each.at >= from && each.at < from + 600_000).map((each) => ({ ...each, own: one.service === "pismo.example" })));
    const clock = (ms) => new Date(ms + 3 * 3_600_000).toISOString().slice(11, 16);
    return [`${clock(from)}–${clock(from + 600_000)}`, ...[true, false].flatMap((own) => [count(part, (one) => one.own === own && one.event === "delivered"), count(part, (one) => one.own === own && one.event === "bounced")]).map(number)];
  });
  return {
    chart: { series: { "срочная очередь": series("urgent"), "общая очередь": series("bulk") } },
    jobs: { lines: jobs.trimEnd() },
    "worker-log": { lines: log.slice(at - 6, at + 6).join("\n") },
    cabinet: { rows: [["вчера, 11:20–11:40", ...fates(before)], ["сегодня, 10:10–11:30", ...fates(today)]] },
    mailboxes: { rows: SERVICES.map((service) => [service, ...fates(today.filter((one) => one.service === service))]) },
    story: { lines: `$ ${story.trimEnd()}` },
    address: { lines: `$ psql -c "SELECT id, name, email FROM hosts WHERE id = 4127"\n${read("host-now.txt").split("\n").slice(0, 3).join("\n")}\n$ curl -s https://stary.example/recipients/${GALINA}\n${read("recipient.txt").trimEnd()}` },
    refusals: { rows: tens },
  };
};
