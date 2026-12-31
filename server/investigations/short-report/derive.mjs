// Улики дела short-report из сырого вывода. Прогон — capture/report.mjs стенда year-2032: отчёты 1 апреля и 1 мая 2032 года, две смены
// ролей между ними и команды дежурного 4 мая. У каждого шага свои часы, строки журналов взяты как есть.
const COMPANIES = { 1: "«Отрог»", 2: "«Линза»", 3: "«Кедр»" };
/** Команда и её вывод по куску первой строки. */
const command = (text, part) => text.split(/\n(?=\$ |klyuch=# )/).filter((block) => block.split("\n")[0].includes(part)).map((block) => block.trim()).join("\n");
const rows = (text) => Object.fromEntries([...text.matchAll(/company=(\d) \S+ ready, rows (\d+)/g)].map(([, company, count]) => [company, count]));

export default ({ read }) => {
  const [march, april] = [rows(read("report-march.log")), rows(read("report-april.log"))];
  const commands = read("commands.txt");
  const table = command(commands, "AS waiting").split("\n").slice(3).filter((line) => line.includes("|")).map((line) => line.split("|").map((cell) => cell.trim()));
  read("report-again.log");
  read("report-fixed.log");
  return {
    history: { rows: Object.entries(COMPANIES).map(([id, name]) => [name, march[id], april[id]]) },
    job: { lines: read("report-april.log") },
    departments: { rows: table },
    file: { lines: command(commands, "cat trips-1-2032-04.csv") },
    schedules: { lines: command(commands, "SELECT id, kind, owner_id, send_to") },
    roles: { lines: ["server-2.log", "server-3.log"].flatMap((file) => read(file).split("\n")).filter((line) => line.includes("[roles]")).join("\n") },
    seen: { lines: command(commands, "who-sees") },
  };
};
