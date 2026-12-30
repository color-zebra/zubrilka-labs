// Улики дела still-approves из сырого вывода. Прогон — bank стенда year-2032: 29 апреля 2032 года, с 11:20 до 12:41.
// Часы сервера уже идут по апрелю 2032 года, поэтому строки журналов взяты как есть. Таблицы собраны из ответов сервера и базы.
const COPIES = ["server-1", "server-2", "server-3", "server-4"];
const INGA = 3217;

const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
const interesting = (line) => /scim|person=3217|by=3217|\[main\]/.test(line);
export const keep = Object.fromEntries(COPIES.map((copy) => [`${copy}.log`, interesting]));

/** Время базы (UTC) → «29 апреля, 11:57». */
const moscow = (text) => {
  const date = new Date(Date.parse(text) + 3 * 3_600_000);
  return `${date.getUTCDate()} ${date.getUTCMonth() === 3 ? "апреля" : "мая"}, ${date.toISOString().slice(11, 16)}`;
};
/** «2032-05-05» → «5 мая». */
const day = (text) => `${Number(text.slice(8))} ${text.slice(5, 7) === "04" ? "апреля" : "мая"}`;
/** Команда и её вывод по началу команды. */
const command = (text, part) => text.split(/\n(?=\$ |klyuch=# )/).filter((block) => block.split("\n")[0].includes(part)).map((block) => block.trim()).join("\n");
const table = (text) => text.split("\n").slice(3).filter((line) => line.includes("|")).map((line) => line.split("|").map((cell) => cell.trim()));

export default ({ read }) => {
  const lines = COPIES.flatMap((copy) => read(`${copy}.log`).split("\n")).filter(Boolean).sort();
  const commands = read("commands.txt");
  const waiting = JSON.parse(read("waiting.json"));
  return {
    "night-check": { lines: read("night-check.log") },
    deputies: { rows: table(command(commands, "FROM deputies")).map(([id, title, since, until]) => [id, title, day(since), day(until)]) },
    session: { lines: command(commands, "session:") },
    waiting: { rows: waiting.map((trip) => [String(trip.id), trip.city, `${number(trip.total)} ₽`, moscow(trip.orderedAt)]) },
    decision: { lines: lines.filter((line) => line.includes(`by=${INGA}`) || line.includes(`person=${INGA}`)).join("\n") },
    departments: { lines: command(commands, `pd.person_id = ${INGA}`) },
    rounds: { lines: lines.filter((line) => line.includes("scim")).join("\n") },
    sent: { lines: read("catalog.log") },
  };
};
