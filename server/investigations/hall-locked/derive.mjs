// Улики дела hall-locked из сырого вывода. Прогон — hall стенда year-2032: 5 августа 2032 года, с 9:00 до 11:10.
// Часы сервера уже идут по августу 2032 года, поэтому строки журналов взяты как есть. Таблицы и график посчитаны по журналам копий.
const COPIES = ["server-1", "server-2", "server-3", "server-4"];
const HALL = "203.0.113.77";
/** Чьи счётчики смотрели: зал, два офиса и адрес, с которого пробуют чужие почты. */
const COUNTERS = [HALL, "198.51.100.24", "203.0.113.180", "192.0.2.66"];
const PERIODS = 13;
const LOGIN = /^\S+T(\d\d):(\d\d):(\d\d)\S* (\S+) \w+ +\[login\] +req=\S+ address=(\S+) email=(\S+) (ok|wrong password|unknown email|refused)/;

const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
const clock = (minutes) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
const command = (text, address) => text.split(/\n(?=\$ )/).filter((block) => block.split("\n")[0].endsWith(`:${address}`)).map((block) => block.trim()).join("\n");

/** Все попытки войти с девяти утра, по порядку. */
export function attempts(read) {
  const lines = COPIES.flatMap((copy) => read(`${copy}.log`).split("\n")).filter((line) => line.includes("[login]")).sort();
  const list = lines.flatMap((line) => {
    const [, h, m, , copy, address, email, result] = LOGIN.exec(line) ?? [];
    const minute = Number(h) * 60 + Number(m);
    return h && minute >= 540 && minute < 540 + PERIODS * 10 ? [{ line, minute, period: Math.floor((minute - 540) / 10), copy, address, email, result }] : [];
  });
  return list;
}
const count = (list, ...results) => list.filter((one) => results.includes(one.result)).length;

export default ({ read }) => {
  const list = attempts(read);
  const hall = list.filter((one) => one.address === HALL);
  const byPeriod = (part, ...results) => Array.from({ length: PERIODS }, (_, i) => count(part.filter((one) => one.period === i), ...results));
  const addresses = [...Map.groupBy(list, (one) => one.address)].sort((a, b) => count(b[1], "ok") - count(a[1], "ok"));
  const numbers = read("numbers.jsonl").trim().split("\n").map((line) => JSON.parse(line));
  const average = (values) => (values.reduce((sum, n) => sum + n, 0) / values.length).toFixed(1).replace(".", ",");
  const commands = read("commands.txt");

  // Люди в зале: сколько раз ошибся каждый. Почту с опечаткой относим к тому же человеку: в ней тот же номер.
  const first = hall.find((one) => one.result === "refused");
  const people = [...Map.groupBy(hall.slice(0, hall.indexOf(first)), (one) => one.email.split("@")[0]).values()];
  const wrong = (person) => count(person, "wrong password", "unknown email");

  return {
    site: { series: { вошли: byPeriod(list, "ok"), отказ: byPeriod(list, "refused") } },
    addresses: { rows: addresses.slice(0, 6).map(([address, part]) => [address, number(count(part, "ok")), number(count(part, "refused"))]) },
    copies: {
      rows: COPIES.map((copy, i) => {
        const own = list.filter((one) => one.copy === copy);
        return [copy, number(own.length), number(count(own, "refused")), `${average(numbers.map((n) => n.copies[i].cpu))} %`];
      }),
    },
    refusals: { lines: hall.slice(hall.indexOf(first) - 6, hall.indexOf(first) + 8).map((one) => one.line).join("\n") },
    people: {
      rows: [0, 1, 2, 3].map((times) => {
        const some = people.filter((person) => wrong(person) === times);
        return [String(times), String(some.length), String(some.filter((person) => count(person, "ok") > 0).length)];
      }),
    },
    windows: {
      rows: Array.from({ length: PERIODS }, (_, i) => {
        const part = hall.filter((one) => one.period === i);
        return [`${clock(540 + i * 10)}–${clock(550 + i * 10)}`, count(part, "ok"), count(part, "wrong password", "unknown email"), count(part, "refused")].map(String);
      }),
    },
    counter: { lines: COUNTERS.map((address) => command(commands, address)).join("\n") },
  };
};
