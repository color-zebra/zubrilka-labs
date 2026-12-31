// Улики дела nobody-comes из сырого вывода. Прогон — capture/calendars.mjs стенда year-2032: чтение чужих календарей с 2 по 24 августа
// 2032 года и команды дежурного. У каждого часа свои часы, строки журналов взяты как есть.
const SITES = { "tihiy-dom": "«Тихий дом»", bereg: "«Берег»", nochleg: "«Ночлег»", domosed: "«Домосед»" };
/** Команда и её вывод по куску первой строки; which — какая по счёту, если таких несколько. */
const command = (text, part, which = 0) => text.split(/\n(?=\$ |klyuch=# )/).filter((block) => block.split("\n")[0].includes(part)).map((block) => block.trim())[which];
const MONTHS = { "08": "августа", "09": "сентября", 10: "октября" };
const human = (date) => `${Number(date.slice(8, 10))} ${MONTHS[date.slice(5, 7)]}`;
const lines = (text) => text.split("\n").filter(Boolean);

/** Строки ответа psql, разрезанные на ячейки. */
const cells = (text) => text.split("\n").slice(3).filter((line) => line.includes("|")).map((line) => line.split("|").map((cell) => cell.trim()));

export default ({ read }) => {
  const [reader, calendars, commands] = [lines(read("reader.log")), lines(read("calendars.log")), read("commands.txt")];
  read("after.log");
  const noon = reader.filter((line) => line.startsWith("2032-08-24T12:"));
  const days = cells(command(commands, "AS most_by_one"));
  const flat = [...reader.filter((line) => line.includes("/20418.ics")), ...calendars.filter((line) => line.includes("flat=7315 "))].sort();
  return {
    unpaid: { rows: days.map(([day, placed, paid, released, stuck, , most]) => [day === "24" ? "24 августа, до 12:00" : `${day} августа`, placed, paid, released, stuck, most]) },
    summary: { lines: [...calendars, ...lines(read("unpaid.log"))].filter((line) => /^2032-08-24T1[12].* done/.test(line)).sort().join("\n") },
    bookings: { lines: command(commands, "FROM bookings WHERE flat_id = 7315") },
    days: {
      rows: cells(command(commands, "FROM closed_days WHERE flat_id = 7315")).map(([first, last, by, at]) => [`${human(first)} — ${human(last)}`, by, `${human(at)}, ${at.slice(11, 16).replace(/^0/, "")}`]),
    },
    reader: { lines: flat.filter((line) => /^2032-08-(17T1[89]|24T12)/.test(line)).join("\n") },
    link: { lines: command(commands, "curl -sL").replaceAll("\r", "") },
    others: {
      rows: Object.entries(SITES).map(([site, name]) => {
        const all = noon.filter((line) => line.includes(`https://${site}.example/`) && line.includes("[fetch]"));
        const failed = all.filter((line) => line.includes(" WARN "));
        return [name, String(all.length), String(all.length - failed.length), String(failed.length)];
      }),
    },
  };
};
