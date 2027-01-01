// Отвозит строки журнала в VictoriaLogs. Строку JSON — по полям, остальное — целым сообщением.
let waiting = [];
const tails = {};
let last = 0;
/** Строки, записанные в одну миллисекунду, остаются в своём порядке. */
function now() {
  last = Math.max(last + 1, Date.now() * 1000);
  return `${new Date(Math.floor(last / 1000)).toISOString().slice(0, -1)}${String(last % 1000).padStart(3, "0")}Z`;
}

export function ship(program, chunk, level) {
  const key = `${program} ${level}`;
  const lines = ((tails[key] ?? "") + chunk).split("\n");
  tails[key] = lines.pop();
  // Ошибка Node занимает много строк подряд: в журнале это одна запись.
  // Продолжение команды Postgres начинает с отступа.
  const records = level === "error" ? [lines.join("\n")] : lines.join("\n").split(/\n(?!\t)/);
  for (const line of records.filter((text) => text.trim())) waiting.push(JSON.stringify(read(program, line, level)));
  if (waiting.length > 5000) waiting = waiting.slice(-5000);
}
function read(program, line, level) {
  try {
    const record = JSON.parse(line);
    if (record && typeof record === "object" && !Array.isArray(record)) return { level, ...record, time: now(), program };
  } catch { /* обычный текст */ }
  return { time: now(), level, msg: line, program };
}

setInterval(async () => {
  if (waiting.length === 0) return;
  const batch = waiting;
  waiting = [];
  const url = "http://vlogs:9428/insert/jsonline?_stream_fields=program&_time_field=time&_msg_field=msg";
  const sent = await fetch(url, { method: "POST", body: batch.join("\n"), signal: AbortSignal.timeout(3000) }).then(({ ok }) => ok, () => false);
  if (!sent) waiting = [...batch, ...waiting];
}, 300);
