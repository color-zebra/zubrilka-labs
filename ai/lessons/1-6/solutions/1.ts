/** Одна строка на каждый день и каждую работу. */
export function dailyReport(calls: ModelCall[]): DayReport[] {
  const groups = Object.values(Object.groupBy(calls, ({ day, feature }) => `${day} ${feature}`)) as ModelCall[][];
  return groups.map((group) => {
    const finished = group.filter(({ outcome }) => outcome !== 'cancelled');
    const human = finished.filter(({ outcome }) => outcome === 'human').length;
    return {
      day: group[0].day,
      feature: group[0].feature,
      calls: group.length,
      seconds: Math.round(group.reduce((sum, { ms }) => sum + ms, 0) / 1000),
      humanShare: finished.length === 0 ? null : Math.round((human / finished.length) * 100),
    };
  });
}
