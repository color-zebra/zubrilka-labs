// Отвозит строки журнала в VictoriaLogs. Строку JSON — по полям, остальное — целым сообщением.
let waiting = [];
const tails = {};

export function ship(program, chunk, level) {
  const key = `${program} ${level}`;
  const lines = ((tails[key] ?? "") + chunk).split("\n");
  tails[key] = lines.pop();
  // Ошибка Node занимает много строк подряд: в журнале это одна запись.
  const records = level === "error" ? [lines.join("\n")] : lines;
  for (const line of records.filter((text) => text.trim())) waiting.push(JSON.stringify(read(program, line, level)));
  if (waiting.length > 5000) waiting = waiting.slice(-5000);
}
function read(program, line, level) {
  try {
    const record = JSON.parse(line);
    if (record && typeof record === "object" && !Array.isArray(record)) return { time: new Date().toISOString(), level, ...record, program };
  } catch { /* обычный текст */ }
  return { time: new Date().toISOString(), level, msg: line, program };
}

setInterval(async () => {
  if (waiting.length === 0) return;
  const batch = waiting;
  waiting = [];
  const url = "http://vlogs:9428/insert/jsonline?_stream_fields=program&_time_field=time&_msg_field=msg";
  const sent = await fetch(url, { method: "POST", body: batch.join("\n"), signal: AbortSignal.timeout(3000) }).then(({ ok }) => ok, () => false);
  if (!sent) waiting = [...batch, ...waiting];
}, 300);
