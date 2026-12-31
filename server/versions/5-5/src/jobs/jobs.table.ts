import type { Tx } from '../db/index.ts';
import { TAKE_SECONDS } from '../times.ts';

/** Виды отложенных дел и что для каждого нужно. */
export interface Payloads {
  /** Написать гостю, что бронь подтверждена. */
  letter: { bookingId: number };
  /** Спросить платёжный сервис, что с платежом на самом деле. */
  ask: { paymentId: string };
  /** Попросить сервис вернуть деньги. */
  refund: { refundId: string };
  /** Написать гостю, что деньги в пути. */
  'refund-letter': { refundId: string };
  /** Открыть загруженное фото и решить, показывать ли его. */
  'check-photo': { photoId: number };
  /** Убрать файл удалённого фото. */
  'erase-photo': { photoId: number };
}
export type Kind = keyof Payloads;

interface JobOf<K extends Kind> {
  id: number;
  kind: K;
  payload: Payloads[K];
  /** Сколько раз уже не вышло. */
  tries: number;
  /** Какое это взятие по счёту: по нему узнают опоздавшего. */
  takeNo: number;
}
/** Задание любого вида. Проверили kind — TypeScript знает, что лежит в payload. */
export type Job = { [K in Kind]: JobOf<K> }[Kind];

/** Таблица заданий, готовая. Как она устроена и почему — в практикуме «Ничего не потерять». */
export class JobsTable {
  constructor(private readonly tx: Tx) {}

  /** Записать дело на потом. Транзакция не состоится — не будет и задания. */
  async add<K extends Kind>(kind: K, payload: Payloads[K]) {
    await this.tx.query('INSERT INTO jobs (kind, payload) VALUES ($1, $2)', [kind, payload]);
  }

  /** Берёт задание на время: «взято до». Не успели к сроку — задание снова ничьё. */
  async next(): Promise<Job | undefined> {
    const { rows } = await this.tx.query(
      `UPDATE jobs SET take_no = take_no + 1,
              taken_until = now() + make_interval(secs => $1)
       WHERE id = ANY(ARRAY(
         SELECT id FROM jobs
         WHERE state = 'waiting' AND (taken_until IS NULL OR taken_until < now())
           AND not_before <= now()
         ORDER BY tries, id
         LIMIT 1
         FOR UPDATE SKIP LOCKED
       ))
       RETURNING id, kind, payload, tries, take_no AS "takeNo"`,
      [TAKE_SECONDS],
    );
    return rows[0];
  }

  async markDone({ id, takeNo }: Job) {
    await this.tx.query(
      "UPDATE jobs SET state = 'done' WHERE id = $1 AND take_no = $2", [id, takeNo],
    );
  }

  /** Не вышло: отпускаем задание, но раньше чем через pause мс его не возьмут. */
  async countTry({ id, takeNo }: Job, error: string, pause: number) {
    await this.tx.query(
      `UPDATE jobs SET tries = tries + 1, last_error = $3, taken_until = NULL,
              not_before = now() + make_interval(secs => $4 / 1000.0)
       WHERE id = $1 AND take_no = $2`,
      [id, takeNo, error, pause],
    );
  }

  /** Дело ещё идёт: «взято до» сдвигается вперёд. */
  async prolong({ id, takeNo }: Job) {
    await this.tx.query(
      `UPDATE jobs SET taken_until = now() + make_interval(secs => $3)
       WHERE id = $1 AND take_no = $2`,
      [id, takeNo, TAKE_SECONDS],
    );
  }

  /** На разбор: исполнитель его больше не возьмёт, дальше решает человек. */
  async putAside({ id, takeNo }: Job, error: string) {
    await this.tx.query(
      `UPDATE jobs SET state = 'review', tries = tries + 1, last_error = $3,
              taken_until = NULL
       WHERE id = $1 AND take_no = $2`,
      [id, takeNo, error],
    );
  }
}
