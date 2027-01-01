// Улики дела agency-sold из сырого вывода. Прогоны стенда june-2033: partners-real — среда, 15 июня 2033 года, с 10:40 до 12:40;
// partners-before — среда, 8 июня, те же часы. Часы у машин сдвинуты целиком, строки журналов взяты как есть.
const TODAY = "partners-real";
const BEFORE = "partners-before";
const FLAT = "2417";
const lines = (text) => text.split("\n").filter(Boolean);
const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
const date = (day) => `${day.slice(8)}.${day.slice(5, 7)}`;
const second = (stamp) => stamp.slice(11, 19);
const minute = (stamp) => Number(stamp.slice(11, 13)) * 60 + Number(stamp.slice(14, 16));
const FROM = 10 * 60 + 40;
const STEP = 10;
const asked = (line) => line.includes("GET /v1/apartments/");
/** От прошлой среды нужны только вопросы о квартирах: из них считают график. */
export const keep = { [`${BEFORE}/day/site.log`]: asked };

const nights = (taken) => taken.filter((one) => one.day >= "2033-06-15" && one.day < "2033-07-01").map((one) => `${date(one.day)} × ${one.nights}`).join(", ") || "нет";
const same = (a, b) => a.price === b.price && a.min_nights === b.min_nights && JSON.stringify(a.taken.map((one) => [one.day, one.nights])) === JSON.stringify(b.taken.map((one) => [one.day, one.nights]));

export default ({ read }) => {
  const site = lines(read(`${TODAY}/day/site.log`)).filter(asked);
  const before = lines(read(`${BEFORE}/day/site.log`)).filter(asked);
  const door = lines(read(`${TODAY}/day/door.log`));
  const worker = lines(read(`${TODAY}/day/worker.log`));
  const klim = lines(read(`${TODAY}/day/agencies.log`)).filter((line) => line.slice(30).startsWith("klim "));
  const changes = lines(read(`${TODAY}/changes.csv`)).map((line) => line.split(";"));
  const ours = new Map(lines(read(`${TODAY}/apartments.jsonl`)).map((line) => JSON.parse(line)).map((one) => [String(one.id), one]));
  const agencies = JSON.parse(read(`${TODAY}/agencies.json`));
  const about = (line) => new RegExp(`(apartments/|changed )${FLAT}\\b`).test(line);

  const points = Array.from({ length: 12 }, (_, i) => FROM + i * STEP);
  const count = (list) => points.map((from) => list.filter((line) => minute(line) >= from && minute(line) < from + STEP).length);

  // Квартиры по тому, сколько прошло между двумя последними переменами. Перемены последних трёх минут ещё в пути, их не считаем.
  const byFlat = new Map();
  for (const [flat, at] of changes) byFlat.set(flat, [...(byFlat.get(flat) ?? []), Date.parse(at.replace(" ", "T").replace("+03", "+03:00"))]);
  const end = Math.max(...[...byFlat.values()].flat());
  const groups = [["одна перемена"], ["две и больше, между последними больше двух минут"], ["две и больше, между последними от минуты до двух"], ["две и больше, между последними меньше минуты"]].map(([name]) => ({ name, flats: 0, apart: 0, free: 0 }));
  for (const [flat, stamps] of byFlat) {
    if (end - stamps.at(-1) < 180_000) continue;
    const gap = stamps.at(-1) - stamps.at(-2);
    const group = groups[stamps.length === 1 ? 0 : gap > 120_000 ? 1 : gap > 60_000 ? 2 : 3];
    group.flats += 1;
    const theirs = agencies.klim[flat];
    if (same(ours.get(flat), theirs)) continue;
    group.apart += 1;
    // Даты заняты, а у Клима их нет в списке занятых.
    if (ours.get(flat).taken.some((one) => !theirs.taken.some((each) => each.day === one.day))) group.free += 1;
  }
  const row = (name, flat) => [name, number(flat.price), nights(flat.taken)];
  return {
    chart: { series: { "неделю назад": count(before), "сегодня": count(site) } },
    booking: { rows: changes.filter(([flat]) => flat === FLAT).map(([, at, who, what]) => [second(at), who, what.replace(/\d{4}-(\d\d)-(\d\d)/, "$2.$1")]) },
    journal: { lines: [`$ grep 'partner=klim apartment=${FLAT} ' notify.log`, ...worker.filter((line) => line.includes(`partner=klim apartment=${FLAT} `))].join("\n") },
    "klim-log": { lines: [`$ grep ${FLAT} klim.log | grep -v sale`, ...klim.filter(about)].join("\n") },
    others: { rows: [row("«Ключ»", ours.get(FLAT)), ...Object.entries(agencies).map(([name, flats]) => row(name, flats[FLAT]))] },
    "server-log": { lines: [`$ grep 'apartments/${FLAT} ' server.log`, ...site.filter((line) => line.includes(`apartments/${FLAT} `))].join("\n") },
    door: { lines: [`$ grep 'apartments/${FLAT}"' access.log | grep -E 'klim|alye-parusa|poputchik'`, ...door.filter((line) => line.includes(`apartments/${FLAT}"`) && /partner=(klim|alye-parusa|poputchik) /.test(line))].join("\n") },
    pairs: { rows: groups.map(({ name, flats, apart, free }) => [name, number(flats), number(apart), number(free)]) },
  };
};
