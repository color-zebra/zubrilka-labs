// Улики дела photos-gone из сырого вывода. Прогоны — evening (13 октября 2032 года с 17:45), morning (14 октября с 10:00) и names (то же утро, посредники) стенда
// autumn-2032. Часы у машин сдвинуты целиком, поэтому строки журналов взяты как есть. Таблицы и график посчитаны по журналам nginx.
import { FLATS, numberOf, photosOf } from "../autumn-2032/photos/world.mjs";

const LINE = /^(\S+) \[(\S+)\] "(\S+) (\S+) [^"]*" (\d+) (\d+) (\S+)$/;
const parse = (text) => text.split("\n").flatMap((line) => {
  const [, address, at, method, path, status] = LINE.exec(line) ?? [];
  return address ? [{ line, address, at, seconds: Date.parse(at) / 1000, method, path, status: Number(status) }] : [];
});
const count = (list, test) => list.filter(test).length;
const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
const comma = (n, digits = 1) => n.toFixed(digits).replace(".", ",");
const isPhoto = (one) => one.path.endsWith(".jpg");
/** Длинный адрес в таблице не помещается: середину пропускаем. */
export const shorten = (address) => (address.includes(":") ? `${address.split(":").slice(0, 3).join(":")}:…:${address.split(":").at(-1)}` : address);

/** Какие снимки лежат на странице квартиры. */
const PHOTOS = new Map(Array.from({ length: FLATS }, (_, flat) => [`/flats/${numberOf(flat)}`, photosOf(flat).map((name) => `/${name}`)]));

/** Гость, который написал Жанне: когда он был на сайте. */
export const GUEST = { from: "10:10", to: "10:16" };
const command = (text, start) => text.split(/\n(?=\[)/).filter((block) => block.startsWith(start)).map((block) => block.replace(/^\[\w+\]/, "").trim());

export default ({ read }) => {
  const evening = parse(read("evening/files-access.log")).filter(isPhoto);
  const begin = Date.parse("2032-10-13T17:45:00+03:00") / 1000;
  const perFive = Array.from({ length: 19 }, (_, i) => count(evening, (one) => Math.floor((one.seconds - begin) / 300) === i));

  const pages = parse(read("morning/site-access.log")).filter((one) => one.path.startsWith("/flats/") && one.status === 200);
  const photos = parse(read("morning/files-access.log"));
  /** Сколько снимков этой квартиры спросили за две секунды после страницы, с любого адреса: за снимками гость может прийти и с другого своего. */
  const asked = (page) => count(photos, (one) => PHOTOS.get(page.path).includes(one.path) && one.seconds >= page.seconds && one.seconds <= page.seconds + 2);
  const last = pages.filter((one) => one.at.slice(11, 16) >= "10:38").slice(0, 12);

  const guest = pages.filter((one) => one.address.includes(":") && one.at.slice(11, 16) >= GUEST.from && one.at.slice(11, 16) <= GUEST.to);
  const [address, visits] = [...Map.groupBy(guest, (one) => one.address)].find(([, list]) => list.length >= 3);
  const all = pages.filter((one) => one.address === address);

  const usage = (run) => read(`${run}/usage.jsonl`).trim().split("\n").map((line) => JSON.parse(line));
  const machineRow = (title, run, from, to) => {
    const list = (run === "evening" ? parse(read("evening/files-access.log")) : photos).filter((one) => one.at.slice(11, 16) >= from && one.at.slice(11, 16) < to);
    const day = run === "evening" ? 17 * 60 + 45 : 10 * 60;
    const minutes = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3)) - day;
    const part = usage(run).filter((one) => one.second >= minutes(from) * 60 && one.second < minutes(to) * 60);
    const cpu = part.reduce((sum, one) => sum + Number.parseFloat(one.cpu), 0) / part.length;
    const memory = Math.max(...part.map((one) => Number.parseFloat(one.memory)));
    return [title, number(list.length), `${comma(cpu)} %`, String(count(list, (one) => one.status >= 500)), String(count(list, (one) => one.status === 404)), `${Math.round(memory)} МБ`];
  };
  const commands = read("morning/commands.txt");
  const [office, phone] = [command(commands, "[office]$ openssl"), command(commands, "[phone]$ openssl")];
  return {
    chart: { series: { запросы: perFive } },
    machine: { rows: [machineRow("вчера, 17:45–18:05", "evening", "17:45", "18:05"), machineRow("вчера, 19:00–19:20", "evening", "19:00", "19:20"), machineRow("сегодня, 10:20–10:40", "morning", "10:20", "10:40")] },
    "old-log": { lines: read("evening/old-access.log") },
    "one-guest": { address, rows: all.map((one) => [one.at.slice(11, 19), one.path, String(PHOTOS.get(one.path).length), String(asked(one))]) },
    guests: { rows: last.map((one) => [shorten(one.address), String(asked(one)), one.at.slice(11, 19), one.path]) },
    dig: { lines: command(read("names/commands.txt"), "[office]$ dig").join("\n") },
    records: { lines: commands.slice(commands.indexOf("[names]$ cat")).split("\n\n")[0].replace(/^\[\w+\]/, "") },
    "cert-office": { lines: office.join("\n") },
    "cert-phone": { lines: phone.join("\n") },
    knock: { lines: command(commands, "[phone]$ nc").join("\n") },
  };
};
