import type { Tx } from '../db/index.ts';
import { TAKE_SECONDS } from '../times.ts';

/** Виды отложенных дел и что для каждого нужно. */
export interface Payloads {
  /** Вернуть залог: номер строки из таблицы refunds. */
  refund: { refundId: number };
  /** Отправить письмо. */
  mail: { to: string; text: string };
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

export class JobsTable {
  constructor(private readonly tx: Tx) {}

  /** Записать дело на потом. Транзакция не состоится — не будет и задания. */
  async add<K extends Kind>(kind: K, payload: Payloads[K]) {
    await this.tx.query(
      'INSERT INTO jobs (kind, payload) VALUES ($1, $2)',
      [kind, payload],
    );
  }

  /** Возвраты, которых ещё нет в очереди: по сто за раз, старые вперёд. */
  async toMove(): Promise<{ id: number; payload: Payloads['refund'] }[]> {
    const { rows } = await this.tx.query(
      `SELECT id, payload FROM jobs
       WHERE kind = 'refund' AND state = 'waiting'
       ORDER BY id LIMIT 100`,
    );
    return rows;
  }

  /** Эти задания уже в очереди. */
  async markMoved(ids: number[]) {
    await this.tx.query("UPDATE jobs SET state = 'moved' WHERE id = ANY($1)", [ids]);
  }

  /** Берёт задание на время: «взято до». Не успели к сроку — задание снова ничьё. Возвраты не трогает: их переносят в очередь. */
  async next(): Promise<Job | undefined> {
    const { rows } = await this.tx.query(
      `UPDATE jobs SET take_no = take_no + 1,
              taken_until = now() + make_interval(secs => $1)
       WHERE id = ANY(ARRAY(
         SELECT id FROM jobs
         WHERE kind <> 'refund' AND state = 'waiting' AND (taken_until IS NULL OR taken_until < now())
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
      "UPDATE jobs SET state = 'done' WHERE id = $1 AND take_no = $2",
      [id, takeNo],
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

  /** Не сейчас: задание вернётся через pause мс, и это не считается неудачей. */
  async postpone({ id, takeNo }: Job, pause: number) {
    await this.tx.query(
      `UPDATE jobs SET taken_until = NULL,
              not_before = now() + make_interval(secs => $3 / 1000.0)
       WHERE id = $1 AND take_no = $2`,
      [id, takeNo, pause],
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

  /** С разбора — обратно в работу, с полным запасом попыток. false — такого задания на разборе нет. */
  async retry(id: number): Promise<boolean> {
    const { rowCount } = await this.tx.query(
      `UPDATE jobs SET state = 'waiting', tries = 0, not_before = now()
       WHERE id = $1 AND state = 'review'`,
      [id],
    );
    return rowCount === 1;
  }

  /** Два числа для дежурного. Считает база, поэтому они верны, даже когда исполнителей нет. */
  async health(): Promise<{ oldest: number; review: number }> {
    const { rows } = await this.tx.query(
      `SELECT count(*) FILTER (WHERE state = 'review')::integer AS review,
              coalesce(extract(epoch FROM
                now() - min(created_at) FILTER (WHERE state = 'waiting')), 0)::integer AS oldest
       FROM jobs`,
    );
    return rows[0];
  }
}
