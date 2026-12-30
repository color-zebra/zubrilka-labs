// Отчёты о качестве: записанные ответы модели и разметка человека лежат в папке evals.
import { readFileSync } from 'node:fs';
import { agreement, judgeReport, type Judged } from './judge.ts';
import { worseGroups, type Scores } from './release.ts';
import { settings } from './settings.ts';

const read = (name: string) => JSON.parse(readFileSync(`${settings.evalsDir}/${name}`, 'utf8'));

export function checkJudge() {
  const rows: Judged[] = read('judge.json');
  return {
    total: rows.length,
    agreed: agreement(rows),
    ...judgeReport(rows),
    missed: rows.filter(({ human, judge }) => human === 'bad' && judge === 'good').map(({ question, answer }) => ({ question, answer })),
  };
}

export function checkRelease() {
  const { before, runs }: { before: Scores; runs: Scores[] } = read('release.json');
  return { before, runs, worse: worseGroups(before, runs) };
}
