// Судья — модель, которая оценивает ответы другой модели. Прежде чем ему верить, его самого проверяют на размеченных ответах.

export interface Judged {
  question: string;
  answer: string;
  /** Что сказал человек и что сказал судья. */
  human: 'good' | 'bad';
  judge: 'good' | 'bad';
}

export interface JudgeReport {
  /** Плохих ответов всего (так решил человек) и сколько из них судья тоже назвал плохими. */
  bad: number;
  caught: number;
  /** Хороших ответов всего и сколько из них судья зря назвал плохими. */
  good: number;
  rejected: number;
}

/** Илья смотрел только на это число: в скольких ответах судья согласен с человеком. */
export const agreement = (rows: Judged[]) => rows.filter(({ human, judge }) => human === judge).length;

export function judgeReport(rows: Judged[]): JudgeReport {
  return { bad: 0, caught: 0, good: 0, rejected: 0 };
}
