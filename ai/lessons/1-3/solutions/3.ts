export function judgeReport(rows: Judged[]): JudgeReport {
  const bad = rows.filter(({ human }) => human === 'bad');
  const good = rows.filter(({ human }) => human === 'good');
  return {
    bad: bad.length,
    caught: bad.filter(({ judge }) => judge === 'bad').length,
    good: good.length,
    rejected: good.filter(({ judge }) => judge === 'bad').length,
  };
}
