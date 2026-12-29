/** Строки docker stats: свои — как есть, чужие контейнеры — одним числом. Имена чужих проектов в репозиторий не попадают. */
export function hideOthers(text) {
  const rows = text.split("\n").filter((line) => /^\S+ [\d.]+% /.test(line));
  const mine = rows.filter((line) => line.startsWith("zubrilka-s11b"));
  const others = rows.filter((line) => !mine.includes(line));
  const cpu = others.reduce((sum, line) => sum + Number.parseFloat(line.split(" ")[1]), 0);
  return [...mine, `прочие контейнеры: ${others.length}, процессор ${cpu.toFixed(0)} % одного ядра`].join("\n") + "\n";
}
