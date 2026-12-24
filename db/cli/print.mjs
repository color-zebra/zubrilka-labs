// Таблица с ответом, как её печатает psql: числа вправо, остальное влево.
export function printTable({ fields, rows }, limit = 60) {
  const text = rows.slice(0, limit).map((row) => row.map((value) => value ?? "NULL"));
  const widths = fields.map(({ name }, i) => Math.max(name.length, ...text.map((row) => row[i].length)));
  const right = fields.map(({ dataTypeID }) => dataTypeID === 1700);
  const line = (cells) => ` ${cells.map((cell, i) => (right[i] ? cell.padStart(widths[i]) : cell.padEnd(widths[i]))).join(" | ")}`.trimEnd();
  console.log(line(fields.map(({ name }) => name)));
  console.log(widths.map((width) => "-".repeat(width + 2)).join("+"));
  for (const row of text) console.log(line(row));
  console.log(rows.length > limit ? `(строк: ${rows.length}, показаны первые ${limit})` : `(строк: ${rows.length})`);
}
