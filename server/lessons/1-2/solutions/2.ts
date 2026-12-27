function findConflicts(rows: BusyRow[]) {
  const byFlat = new Map<number, number[]>();
  rows.forEach((row, index) => {
    const same = byFlat.get(row.flatId);
    if (same) same.push(index);
    else byFlat.set(row.flatId, [index]);
  });
  return rows.flatMap((row, index) => {
    const clash = byFlat.get(row.flatId)!.some((i) =>
      i !== index && row.from < rows[i].to && rows[i].from < row.to);
    return clash ? [index] : [];
  });
}
